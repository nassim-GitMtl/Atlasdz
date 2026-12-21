'use client';
import { SaveButton } from '@/components/save-button';

import type { Role, RoleSpace } from '@atlas/contracts';
import { useActionState, useState } from 'react';
import {
  assignRoleAction,
  removeRoleAction,
  saveRoleAction,
  type RoleState,
} from '@/app/roles/actions';
import { lang, type Locale } from '@/lib/i18n';
import { featureGroups, featureHint, featureName } from '@/lib/role-copy';

function Message({ state, locale }: { readonly state: RoleState; readonly locale: Locale }) {
  if (state.done)
    return (
      <p className="notice success" role="status">
        {state.done === 'saved'
          ? lang(locale, 'Rôle enregistré.', 'حُفظ الدور.', 'Role saved.')
          : state.done === 'removed'
            ? lang(locale, 'Rôle supprimé.', 'حُذف الدور.', 'Role removed.')
            : lang(
                locale,
                'Rôle changé : il s’applique dès sa prochaine action.',
                'تغيّر الدور: يسري من إجرائه التالي.',
                'Role changed: it applies from their next action.',
              )}
      </p>
    );
  if (!state.error) return null;
  const words: Record<string, [string, string, string]> = {
    name: [
      'Le nom doit compter de 2 à 60 caractères.',
      'يجب أن يتكون الاسم من 2 إلى 60 حرفًا.',
      'The name must have 2 to 60 characters.',
    ],
    empty: [
      'Activez au moins un accès.',
      'فعّل صلاحية واحدة على الأقل.',
      'Turn on at least one access.',
    ],
    taken: ['Un rôle porte déjà ce nom.', 'يوجد دور بهذا الاسم.', 'A role already has this name.'],
    limit: ['20 rôles au plus.', '20 دورًا كحد أقصى.', '20 roles at most.'],
    inUse: [
      'Des membres ont ce rôle : donnez-leur un autre rôle d’abord.',
      'لدى أعضاء هذا الدور: امنحهم دورًا آخر أولًا.',
      'Members hold this role: give them another role first.',
    ],
    notFound: [
      'Ce rôle ou ce membre n’existe plus.',
      'هذا الدور أو العضو لم يعد موجودًا.',
      'This role or member no longer exists.',
    ],
    forbidden: [
      'Réservé à l’administrateur ou au propriétaire (code de sécurité requis).',
      'مخصص للمسؤول أو المالك (رمز الأمان مطلوب).',
      'For the administrator or owner (security code required).',
    ],
  };
  const [fr, ar, en] = words[state.error] ?? [
    'Enregistrement impossible. Réessayez.',
    'تعذّر الحفظ. أعد المحاولة.',
    'Could not save. Try again.',
  ];
  return (
    <p className="notice error" role="alert">
      {lang(locale, fr, ar, en)}
    </p>
  );
}

/**
 * A role's name and its switches, grouped like the menu: « Voir » opens the page, « Modifier »
 * allows changes there (and turns « Voir » on). Approved layout, 2026-12-09.
 */
export function RoleEditor({
  space,
  locale,
  features,
  role,
}: {
  readonly space: RoleSpace;
  readonly locale: Locale;
  readonly features: readonly { key: string; editable: boolean }[];
  readonly role?: Role;
}) {
  const [state, action, pending] = useActionState(saveRoleAction, {});
  const start = () => ({ ...(role?.grants ?? {}) });
  const [grants, setGrants] = useState<Record<string, string>>(start);
  const [seen, setSeen] = useState(state.at);
  // A new role starts empty again once saved.
  if (!role && state.at !== seen) {
    setSeen(state.at);
    setGrants({});
  }
  const editable = new Map(features.map((feature) => [feature.key, feature.editable]));
  const set = (key: string, access: string) => setGrants((all) => ({ ...all, [key]: access }));
  const idBase = `role-${role?.id ?? 'new'}`;
  return (
    <form action={action} className="role-editor" key={role ? role.id : `new-${state.at ?? 0}`}>
      <input type="hidden" name="space" value={space} />
      {role?.id && <input type="hidden" name="id" value={role.id} />}
      <div className="field">
        <label htmlFor={`${idBase}-name`}>
          {lang(locale, 'Nom du rôle', 'اسم الدور', 'Role name')}
        </label>
        <input
          id={`${idBase}-name`}
          name="name"
          required
          minLength={2}
          maxLength={60}
          defaultValue={role?.name ?? ''}
          placeholder={
            space === 'staff'
              ? lang(locale, 'Ex. Comptabilité', 'مثال: المحاسبة', 'E.g. Accounting')
              : lang(locale, 'Ex. Préparateur', 'مثال: المحضّر', 'E.g. Packer')
          }
        />
      </div>
      {featureGroups(space, locale).map((group) => (
        <fieldset key={group.title} className="role-group">
          <legend>{group.title}</legend>
          <div className="role-group__head" aria-hidden="true">
            <span />
            <span>{lang(locale, 'Voir', 'عرض', 'View')}</span>
            <span>{lang(locale, 'Modifier', 'تعديل', 'Edit')}</span>
          </div>
          {group.keys
            .filter((key) => editable.has(key))
            .map((key) => {
              const access = grants[key] ?? 'NONE';
              const name = featureName(space, key, locale);
              return (
                <div key={key} className="role-row">
                  <span className="role-row__text">
                    <strong>{name}</strong>
                    <small>{featureHint(space, key, locale)}</small>
                  </span>
                  <label className="switch">
                    <input
                      type="checkbox"
                      role="switch"
                      name={`view:${key}`}
                      checked={access !== 'NONE'}
                      onChange={(event) => set(key, event.target.checked ? 'VIEW' : 'NONE')}
                    />
                    <span className="sr-only">
                      {lang(locale, `Voir : ${name}`, `عرض: ${name}`, `View: ${name}`)}
                    </span>
                  </label>
                  {editable.get(key) ? (
                    <label className="switch">
                      <input
                        type="checkbox"
                        role="switch"
                        name={`edit:${key}`}
                        checked={access === 'EDIT'}
                        onChange={(event) => set(key, event.target.checked ? 'EDIT' : 'VIEW')}
                      />
                      <span className="sr-only">
                        {lang(locale, `Modifier : ${name}`, `تعديل: ${name}`, `Edit: ${name}`)}
                      </span>
                    </label>
                  ) : (
                    <span
                      className="role-row__none"
                      title={lang(locale, 'Lecture seule', 'قراءة فقط', 'Read only')}
                    >
                      —
                    </span>
                  )}
                </div>
              );
            })}
        </fieldset>
      ))}
      <Message state={state} locale={locale} />
      <SaveButton
        className="button"
        locale={locale}
        pending={pending}
        result={state}
        ok={!!state.done && !state.error}
      >
        {role
          ? lang(locale, 'Enregistrer le rôle', 'حفظ الدور', 'Save the role')
          : lang(locale, 'Créer le rôle', 'إنشاء الدور', 'Create the role')}
      </SaveButton>
    </form>
  );
}

/** Removes a role nobody holds. */
export function RemoveRoleForm({
  space,
  id,
  name,
  locale,
}: {
  readonly space: RoleSpace;
  readonly id: string;
  readonly name: string;
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(removeRoleAction, {});
  return (
    <form action={action} className="role-remove">
      <input type="hidden" name="space" value={space} />
      <input type="hidden" name="id" value={id} />
      <Message state={state} locale={locale} />
      <button
        className="button danger small"
        type="submit"
        disabled={pending}
        aria-label={lang(locale, `Supprimer ${name}`, `حذف ${name}`, `Remove ${name}`)}
      >
        {lang(locale, 'Supprimer le rôle', 'حذف الدور', 'Remove the role')}
      </button>
    </form>
  );
}

/** The role dropdown on the team page. */
export function AssignRoleForm({
  space,
  userId,
  email,
  current,
  roles,
  locale,
}: {
  readonly space: RoleSpace;
  readonly userId: string;
  readonly email: string;
  readonly current: string | null;
  readonly roles: readonly { id: string; name: string }[];
  readonly locale: Locale;
}) {
  const [state, action, pending] = useActionState(assignRoleAction, {});
  const label = lang(locale, `Rôle de ${email}`, `دور ${email}`, `Role of ${email}`);
  return (
    // Keyed on the current role: after a change the list shows the new one (React resets forms).
    <form action={action} className="role-assign" key={current ?? 'none'}>
      <input type="hidden" name="space" value={space} />
      <input type="hidden" name="userId" value={userId} />
      <select name="roleId" defaultValue={current ?? ''} aria-label={label} required>
        {roles.map((role) => (
          <option key={role.id} value={role.id}>
            {role.name}
          </option>
        ))}
      </select>
      <button className="button secondary small" type="submit" disabled={pending}>
        {lang(locale, 'Appliquer', 'تطبيق', 'Apply')}
      </button>
      <Message state={state} locale={locale} />
    </form>
  );
}
