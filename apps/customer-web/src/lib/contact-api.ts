import {
  TeamTicketDetailSchema,
  TeamTicketListSchema,
  type CreateContactInput,
} from '@atlas/contracts';
import { z } from 'zod';
import { customerApiOrigin } from './customer-security';

/** Why a « Contactez-nous » call failed: signed out, a guest account, or anything else. */
export class ContactApiError extends Error {
  public constructor(public readonly reason: 'auth' | 'guest' | 'missing' | 'unavailable') {
    super(reason);
  }
}

async function call<T>(
  path: string,
  schema: z.ZodType<T>,
  token: string,
  body?: { json: unknown } | { image: ArrayBuffer; type: string },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(new URL(path, customerApiOrigin(process.env)), {
      method: body === undefined ? 'GET' : 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${token}`,
        ...(body === undefined
          ? {}
          : { 'content-type': 'json' in body ? 'application/json' : body.type }),
      },
      ...(body === undefined
        ? {}
        : { body: 'json' in body ? JSON.stringify(body.json) : body.image }),
    });
  } catch {
    throw new ContactApiError('unavailable');
  }
  if (response.status === 401) throw new ContactApiError('auth');
  if (response.status === 404) throw new ContactApiError('missing');
  if (!response.ok) {
    const code = z.object({ code: z.string() }).safeParse(await response.json().catch(() => null));
    throw new ContactApiError(
      code.success && code.data.code === 'ACCOUNT_REQUIRED'
        ? 'guest'
        : response.status === 403
          ? 'auth'
          : 'unavailable',
    );
  }
  return schema.parse(await response.json());
}

const one = (id: string) => `/api/v1/contact/${encodeURIComponent(id)}`;

export const listContact = (token: string) => call('/api/v1/contact', TeamTicketListSchema, token);
export const getContact = (token: string, id: string) =>
  call(one(id), TeamTicketDetailSchema, token);
export const createContact = (token: string, input: CreateContactInput) =>
  call('/api/v1/contact', TeamTicketDetailSchema, token, { json: input });
export const sendContact = (token: string, id: string, body: string) =>
  call(`${one(id)}/messages`, TeamTicketDetailSchema, token, { json: { body } });
export const sendContactPhoto = (token: string, id: string, image: ArrayBuffer, type: string) =>
  call(`${one(id)}/photo`, TeamTicketDetailSchema, token, { image, type });
