import type { MailMessage } from './mailer.js';

type Locale = 'fr' | 'ar' | 'en';

export function sellerInvitationMail(
  to: string,
  locale: Locale,
  storeName: string,
  link: string,
): MailMessage {
  if (locale === 'en')
    return {
      to,
      account: true,
      subject: `Atlas DZ — Join the ${storeName} team`,
      text: `Hello,\n\nThe owner of the shop "${storeName}" invited you to help with its orders on Atlas DZ Seller Center.\nChoose your password with this link (valid for 7 days, single use), then set up two-step sign-in:\n${link}\n\nIf you do not know this shop, ignore this message.\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        account: true,
        subject: `أطلس دي زد — انضم إلى فريق ${storeName}`,
        text: `مرحبًا،\n\nدعاك صاحب المتجر «${storeName}» لمساعدته في معالجة الطلبات على فضاء البائع في أطلس دي زد.\nاختر كلمة المرور من هذا الرابط (صالح 7 أيام، ويُستعمل مرة واحدة)، ثم فعّل التحقق بخطوتين:\n${link}\n\nإذا كنت لا تعرف هذا المتجر، تجاهل هذه الرسالة.\n\nأطلس دي زد`,
      }
    : {
        to,
        account: true,
        subject: `Atlas DZ — Rejoignez l’équipe de ${storeName}`,
        text: `Bonjour,\n\nLe propriétaire de la boutique « ${storeName} » vous invite à l’aider à traiter ses commandes sur l’Espace vendeur Atlas DZ.\nChoisissez votre mot de passe avec ce lien (valable 7 jours, à usage unique), puis activez la connexion en deux étapes :\n${link}\n\nSi vous ne connaissez pas cette boutique, ignorez ce message.\n\nAtlas DZ`,
      };
}

export function passwordResetMail(to: string, locale: Locale, link: string): MailMessage {
  if (locale === 'en')
    return {
      to,
      account: true,
      subject: 'Atlas DZ — Password reset',
      text: `Hello,\n\nA password reset was requested for your account. Open this link within 30 minutes:\n${link}\n\nIf you did not ask for this, ignore this message: your password has not changed.\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        account: true,
        subject: 'أطلس دي زد — إعادة تعيين كلمة المرور',
        text: `مرحبًا،\n\nطُلب إعادة تعيين كلمة مرور حسابك. افتح الرابط التالي خلال 30 دقيقة:\n${link}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة؛ كلمة مرورك لم تتغير.\n\nأطلس دي زد`,
      }
    : {
        to,
        account: true,
        subject: 'Atlas DZ — Réinitialisation du mot de passe',
        text: `Bonjour,\n\nUne réinitialisation du mot de passe de votre compte a été demandée. Ouvrez ce lien dans les 30 minutes :\n${link}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre mot de passe n’a pas changé.\n\nAtlas DZ`,
      };
}

export function guestAccountMail(to: string, locale: Locale, link: string): MailMessage {
  if (locale === 'en')
    return {
      to,
      account: true,
      subject: 'Atlas DZ — Your account is ready',
      text: `Hello,\n\nThank you for your order. We created your account with this email address so you can follow your orders.\nChoose your password with this link (valid for 7 days, single use):\n${link}\n\nIf you did not order anything, ignore this message.\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        account: true,
        subject: 'أطلس دي زد — حسابك جاهز',
        text: `مرحبًا،\n\nشكرًا على طلبك. أنشأنا لك حسابًا بهذا البريد الإلكتروني لتتابع طلباتك.\nاختر كلمة المرور من هذا الرابط (صالح 7 أيام، ويُستعمل مرة واحدة):\n${link}\n\nإذا لم تطلب شيئًا، تجاهل هذه الرسالة.\n\nأطلس دي زد`,
      }
    : {
        to,
        account: true,
        subject: 'Atlas DZ — Votre compte est prêt',
        text: `Bonjour,\n\nMerci pour votre commande. Nous avons créé votre compte avec cette adresse pour que vous puissiez suivre vos commandes.\nChoisissez votre mot de passe avec ce lien (valable 7 jours, à usage unique) :\n${link}\n\nSi vous n’avez rien commandé, ignorez ce message.\n\nAtlas DZ`,
      };
}

export function sellerReviewedMail(
  to: string,
  locale: Locale,
  approved: boolean,
  storeName: string,
  reason: string | null,
): MailMessage {
  if (locale === 'en')
    return {
      to,
      subject: approved ? 'Atlas DZ — Your shop is approved' : 'Atlas DZ — Your shop application',
      text: approved
        ? `Hello,\n\nYour shop “${storeName}” is approved. You can now propose your products and publish your offers from the Seller Center.\n\nAtlas DZ`
        : `Hello,\n\nYour shop “${storeName}” was not approved.${reason ? `\nReason: ${reason}` : ''}\n\nAtlas DZ`,
    };
  if (locale === 'ar') {
    return {
      to,
      subject: approved ? 'أطلس دي زد — تمت الموافقة على متجرك' : 'أطلس دي زد — طلب المتجر',
      text: approved
        ? `مرحبًا،\n\nتمت الموافقة على متجر «${storeName}». يمكنك الآن اقتراح منتجاتك ونشر عروضك من فضاء البائع.\n\nأطلس دي زد`
        : `مرحبًا،\n\nلم تتم الموافقة على متجر «${storeName}».${reason ? `\nالسبب: ${reason}` : ''}\n\nأطلس دي زد`,
    };
  }
  return {
    to,
    subject: approved
      ? 'Atlas DZ — Votre boutique est validée'
      : 'Atlas DZ — Votre demande de boutique',
    text: approved
      ? `Bonjour,\n\nVotre boutique « ${storeName} » est validée. Vous pouvez maintenant proposer vos produits et publier vos offres depuis l’Espace vendeur.\n\nAtlas DZ`
      : `Bonjour,\n\nVotre boutique « ${storeName} » n’a pas été validée.${reason ? `\nMotif : ${reason}` : ''}\n\nAtlas DZ`,
  };
}

export function newSellerOrderMail(
  to: string,
  locale: Locale,
  link: string,
  totalDzd: string,
  deadline: string,
): MailMessage {
  if (locale === 'en')
    return {
      to,
      subject: 'Atlas DZ — New order',
      text: `Hello,\n\nYou received a new order (cash on delivery) of DZD ${totalDzd}.\nAccept or refuse it before ${deadline}:\n${link}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: 'أطلس دي زد — طلب جديد',
        text: `مرحبًا،\n\nوصلك طلب جديد (الدفع عند الاستلام) بقيمة ${totalDzd} دج.\nيرجى قبوله أو رفضه قبل ${deadline}:\n${link}\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: 'Atlas DZ — Nouvelle commande',
        text: `Bonjour,\n\nVous avez reçu une nouvelle commande (paiement à la livraison) de ${totalDzd} DA.\nAcceptez-la ou refusez-la avant le ${deadline} :\n${link}\n\nAtlas DZ`,
      };
}

export function sellerOrderReminderMail(
  to: string,
  locale: Locale,
  link: string,
  totalDzd: string,
  deadline: string,
): MailMessage {
  if (locale === 'en')
    return {
      to,
      subject: 'Atlas DZ — Reminder: order waiting for you',
      text: `Hello,\n\nAn order of DZD ${totalDzd} is still waiting for your answer. After ${deadline} it is cancelled automatically and the customer is told:\n${link}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: 'أطلس دي زد — تذكير: طلب في انتظار قبولك',
        text: `مرحبًا،\n\nطلب بقيمة ${totalDzd} دج لا يزال في انتظار قبولك. بعد ${deadline} يُلغى تلقائيًا ويُبلَّغ الزبون:\n${link}\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: 'Atlas DZ — Rappel : commande à accepter',
        text: `Bonjour,\n\nUne commande de ${totalDzd} DA attend toujours votre réponse. Après le ${deadline}, elle sera annulée automatiquement et le client prévenu :\n${link}\n\nAtlas DZ`,
      };
}

export function sellerOrderCancelledMail(to: string, locale: Locale, link: string): MailMessage {
  if (locale === 'en')
    return {
      to,
      subject: 'Atlas DZ — Order cancelled by the customer',
      text: `Hello,\n\nThe customer cancelled this order: do not prepare or ship it.\n${link}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: 'أطلس دي زد — ألغى الزبون طلبًا',
        text: `مرحبًا،\n\nألغى الزبون هذا الطلب. لا تحضّره ولا ترسله:\n${link}\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: 'Atlas DZ — Commande annulée par le client',
        text: `Bonjour,\n\nLe client a annulé cette commande : ne la préparez pas et ne l’expédiez pas.\n${link}\n\nAtlas DZ`,
      };
}

export function verifyEmailMail(to: string, locale: Locale, link: string): MailMessage {
  if (locale === 'en')
    return {
      to,
      account: true,
      subject: 'Atlas DZ — Confirm your email address',
      text: `Hello,\n\nTo confirm your email address and be able to order, open this link within 24 hours:\n${link}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        account: true,
        subject: 'أطلس دي زد — تأكيد بريدك الإلكتروني',
        text: `مرحبًا،\n\nلتأكيد بريدك الإلكتروني وتفعيل الطلب، افتح هذا الرابط خلال 24 ساعة:\n${link}\n\nأطلس دي زد`,
      }
    : {
        to,
        account: true,
        subject: 'Atlas DZ — Confirmez votre adresse e-mail',
        text: `Bonjour,\n\nPour confirmer votre adresse e-mail et pouvoir commander, ouvrez ce lien dans les 24 heures :\n${link}\n\nAtlas DZ`,
      };
}

export function customerOrderPlacedMail(
  to: string,
  locale: Locale,
  link: string,
  totalDzd: string,
  sellerNames: readonly string[],
  /** One-tap confirmation (or "I did not order this") for the sellers; null if unavailable. */
  confirmLink: string | null = null,
): MailMessage {
  if (locale === 'en')
    return {
      to,
      subject: 'Atlas DZ — Order received',
      text: `Hello,\n\nYour order (cash on delivery) of DZD ${totalDzd} is recorded.\nSellers: ${sellerNames.join(', ')}\n${confirmLink ? `Confirm it in one tap (or tell us you did not place it):\n${confirmLink}\n` : ''}Each seller will confirm their part. Follow your order:\n${link}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: 'أطلس دي زد — تم تسجيل طلبك',
        text: `مرحبًا،\n\nتم تسجيل طلبك (الدفع عند الاستلام) بقيمة ${totalDzd} دج.\nالبائعون: ${sellerNames.join('، ')}\n${confirmLink ? `أكّد طلبك بنقرة (أو أخبرنا أنك لم تطلبه):\n${confirmLink}\n` : ''}سيؤكد كل بائع جزءه من الطلب. تابع طلبك:\n${link}\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: 'Atlas DZ — Commande enregistrée',
        text: `Bonjour,\n\nVotre commande (paiement à la livraison) de ${totalDzd} DA est enregistrée.\nVendeurs : ${sellerNames.join(', ')}\n${confirmLink ? `Confirmez-la en un clic (ou signalez que vous ne l’avez pas passée) :\n${confirmLink}\n` : ''}Chaque vendeur va confirmer sa partie. Suivre la commande :\n${link}\n\nAtlas DZ`,
      };
}

const statusText = {
  fr: {
    ACCEPTED: 'a accepté votre commande',
    SHIPPED: 'a expédié votre commande',
    DELIVERY_REPORTED:
      'indique avoir livré votre commande. Confirmez la réception sur le site si vous l’avez reçue',
    DELIVERY_FAILED:
      'n’a pas pu vous livrer ; le colis lui revient et vous n’avez rien à payer. Si c’est une erreur, écrivez-lui depuis la commande',
    REJECTED: 'n’a pas pu accepter votre commande (aucun paiement n’est dû)',
    EXPIRED: 'n’a pas répondu à temps ; la commande est annulée (aucun paiement n’est dû)',
    // Pre-order import stages (owner, 2026-12-20).
    BOUGHT: 'a acheté votre précommande',
    ARRIVED: 'a reçu votre précommande en Algérie ; elle sera bientôt expédiée',
    // The shop changed the order (owner, 2026-12-22).
    EDITED:
      'a modifié votre commande (produits, prix ou adresse). Voyez le détail ; vous pouvez lui écrire ou annuler avant l’expédition',
    TRACKING_CHANGED: 'a mis à jour le suivi de votre colis',
  },
  en: {
    ACCEPTED: 'accepted your order',
    SHIPPED: 'shipped your order',
    DELIVERY_REPORTED:
      'says your order was delivered. Confirm receipt on the website if you received it',
    DELIVERY_FAILED:
      'could not deliver your order; the parcel goes back to them and you owe nothing. If this is a mistake, write to them from the order',
    REJECTED: 'could not accept your order (nothing is owed)',
    EXPIRED: 'did not answer in time; the order is cancelled (nothing is owed)',
    BOUGHT: 'bought your pre-order',
    ARRIVED: 'received your pre-order in Algeria; it will ship soon',
    EDITED:
      'changed your order (products, prices or address). See the details; you can write to them or cancel before it ships',
    TRACKING_CHANGED: 'updated your parcel’s tracking',
  },
  ar: {
    ACCEPTED: 'قبل طلبك',
    SHIPPED: 'شحن طلبك',
    DELIVERY_REPORTED: 'يصرّح بأنه سلّم طلبك. أكّد الاستلام على الموقع إذا استلمته',
    DELIVERY_FAILED:
      'لم يتمكن من توصيل طلبك؛ يعود الطرد إليه ولا يُستحق عليك أي دفع. إن كان هناك خطأ، راسله من صفحة الطلب',
    REJECTED: 'لم يتمكن من قبول طلبك (لا يُستحق أي دفع)',
    EXPIRED: 'لم يرد في الوقت المحدد؛ أُلغي الطلب (لا يُستحق أي دفع)',
    BOUGHT: 'اشترى طلبك المسبق',
    ARRIVED: 'استلم طلبك المسبق في الجزائر؛ سيُشحن قريبًا',
    EDITED:
      'عدّل طلبك (المنتجات أو الأسعار أو العنوان). اطّلع على التفاصيل؛ يمكنك مراسلته أو الإلغاء قبل الشحن',
    TRACKING_CHANGED: 'حدّث تتبع طردك',
  },
} as const;
export type NotifiedStatus = keyof (typeof statusText)['fr'];
export const NOTIFIED_STATUSES = Object.keys(statusText.fr) as NotifiedStatus[];
export const orderStatusText = (locale: Locale, status: NotifiedStatus): string =>
  statusText[locale][status];

export function customerOrderStatusMail(
  to: string,
  locale: Locale,
  status: NotifiedStatus,
  sellerName: string,
  link: string,
  /** No reference: the shop delivers itself, or the carrier gave no number. */
  shipment: { carrier: string; trackingReference: string | null; url: string | null } | null,
): MailMessage {
  const parcel =
    shipment === null
      ? ''
      : locale === 'en'
        ? `\nCarrier: ${shipment.carrier}${shipment.trackingReference ? ` — tracking: ${shipment.trackingReference}` : ''}`
        : locale === 'ar'
          ? `\nالناقل: ${shipment.carrier}${shipment.trackingReference ? ` — مرجع التتبع: ${shipment.trackingReference}` : ''}`
          : `\nTransporteur : ${shipment.carrier}${shipment.trackingReference ? ` — suivi : ${shipment.trackingReference}` : ''}`;
  // « Suivre mon colis »: the carrier's own page, under the number.
  const tracking = shipment?.url ? `${parcel}\n${shipment.url}` : parcel;
  if (locale === 'en')
    return {
      to,
      subject: `Atlas DZ — Order update (${sellerName})`,
      text: `Hello,\n\nThe seller “${sellerName}” ${statusText.en[status]}.${tracking}\n${link}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: `أطلس دي زد — تحديث الطلب (${sellerName})`,
        text: `مرحبًا،\n\nالبائع «${sellerName}» ${statusText.ar[status]}.${tracking}\n${link}\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: `Atlas DZ — Mise à jour de commande (${sellerName})`,
        text: `Bonjour,\n\nLe vendeur « ${sellerName} » ${statusText.fr[status]}.${tracking}\n${link}\n\nAtlas DZ`,
      };
}

/** Staff decision on a seller's offer: online, or refused with the reason to fix. */
export function offerDecisionMail(
  to: string,
  locale: Locale,
  link: string,
  title: string,
  reason: string | null,
): MailMessage {
  if (locale === 'en')
    return reason === null
      ? {
          to,
          subject: `Atlas DZ — Your offer is live: ${title}`,
          text: `Hello,\n\nYour offer “${title}” was approved: customers can see it.\n${link}\n\nAtlas DZ`,
        }
      : {
          to,
          subject: `Atlas DZ — Offer not approved: ${title}`,
          text: `Hello,\n\nYour offer “${title}” was not approved.\nReason: ${reason}\n\nEdit it and save it to send it back for review:\n${link}\n\nAtlas DZ`,
        };
  if (locale === 'ar')
    return reason === null
      ? {
          to,
          subject: `أطلس دي زد — عرضك منشور: ${title}`,
          text: `مرحبًا،\n\nتمت الموافقة على عرضك «${title}» وأصبح ظاهرًا للزبائن.\n${link}\n\nأطلس دي زد`,
        }
      : {
          to,
          subject: `أطلس دي زد — لم تتم الموافقة على عرضك: ${title}`,
          text: `مرحبًا،\n\nلم تتم الموافقة على عرضك «${title}».\nالسبب: ${reason}\n\nعدّل العرض وأعد حفظه لإرساله للمراجعة من جديد:\n${link}\n\nأطلس دي زد`,
        };
  return reason === null
    ? {
        to,
        subject: `Atlas DZ — Votre offre est en ligne : ${title}`,
        text: `Bonjour,\n\nVotre offre « ${title} » a été validée : elle est visible par les clients.\n${link}\n\nAtlas DZ`,
      }
    : {
        to,
        subject: `Atlas DZ — Offre non validée : ${title}`,
        text: `Bonjour,\n\nVotre offre « ${title} » n’a pas été validée.\nMotif : ${reason}\n\nModifiez-la puis enregistrez-la pour la renvoyer en validation :\n${link}\n\nAtlas DZ`,
      };
}

/** A product the customer waited for can be bought again (sent once per alert). */
export function backInStockMail(
  to: string,
  locale: Locale,
  title: string,
  link: string,
): MailMessage {
  if (locale === 'en')
    return {
      to,
      subject: `Atlas DZ — Back in stock: ${title}`,
      text: `Hello,\n\n“${title}” is available again. Stock can run out quickly.\n${link}\n\nYou asked to be told once; this alert is now closed.\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: `أطلس دي زد — عاد إلى المخزون: ${title}`,
        text: `مرحبًا،\n\n«${title}» متوفر من جديد. قد ينفد المخزون بسرعة.\n${link}\n\nطلبت إشعارًا واحدًا؛ تم إغلاق هذا التنبيه الآن.\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: `Atlas DZ — De retour en stock : ${title}`,
        text: `Bonjour,\n\n« ${title} » est de nouveau disponible. Le stock peut partir vite.\n${link}\n\nVous aviez demandé à être prévenu une fois : cette alerte est maintenant close.\n\nAtlas DZ`,
      };
}

/** « Bons plans » (owner, 2026-12-20): to clients who did not turn them off, with how to stop. */
export function dealsMail(
  to: string,
  locale: Locale,
  title: string,
  body: string,
  link: string,
  accountLink: string,
): MailMessage {
  if (locale === 'en')
    return {
      to,
      subject: `Atlas DZ — ${title}`,
      text: `Hello,\n\n${body}\n${link}\n\nYou receive deals and news as an Atlas DZ client. To stop: ${accountLink}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: `أطلس دي زد — ${title}`,
        text: `مرحبًا،\n\n${body}\n${link}\n\nتصلك العروض والجديد بصفتك عميلًا في أطلس دي زد. للإيقاف: ${accountLink}\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: `Atlas DZ — ${title}`,
        text: `Bonjour,\n\n${body}\n${link}\n\nVous recevez les bons plans et nouveautés en tant que client Atlas DZ. Pour ne plus les recevoir : ${accountLink}\n\nAtlas DZ`,
      };
}

/** Cart reminder (owner, 2026-12-18): sent once for a cart that waited 24 hours. */
export function cartReminderMail(
  to: string,
  locale: Locale,
  items: number,
  link: string,
  accountLink: string,
): MailMessage {
  if (locale === 'en')
    return {
      to,
      subject: 'Atlas DZ — Your cart is waiting',
      text: `Hello,\n\n${items === 1 ? '1 item is' : `${items} items are`} still in your cart. Prices and stock may change: finish your order when you are ready.\n${link}\n\nOne e-mail per cart. To stop these reminders: ${accountLink}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: 'أطلس دي زد — سلّتك في انتظارك',
        text: `مرحبًا،\n\n${items === 1 ? 'منتج واحد ما زال' : `${items} منتجات ما زالت`} في سلّتك. قد تتغير الأسعار والمخزون: أكمل طلبك متى شئت.\n${link}\n\nبريد واحد لكل سلة. لإيقاف هذه التذكيرات: ${accountLink}\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: 'Atlas DZ — Votre panier vous attend',
        text: `Bonjour,\n\n${items === 1 ? '1 article est' : `${items} articles sont`} toujours dans votre panier. Les prix et le stock peuvent changer : finalisez votre commande quand vous voulez.\n${link}\n\nUn seul e-mail par panier. Pour ne plus recevoir ces rappels : ${accountLink}\n\nAtlas DZ`,
      };
}

/** Low stock (owner, 2026-12-18): the shop's offers that fell to its threshold, items left each. */
export function lowStockMail(
  to: string,
  locale: Locale,
  items: readonly { readonly title: string; readonly left: number }[],
  link: string,
): MailMessage {
  const list = items.map((item) => `- ${item.title} : ${item.left}`).join('\n');
  if (locale === 'en')
    return {
      to,
      subject: `Atlas DZ — Low stock: ${items.length} offer(s)`,
      text: `Hello,\n\nThese offers are running low (items left):\n${list}\n\nAdd stock before they sell out:\n${link}\n\nYou choose when to be told on the same page (0 = never).\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: `أطلس دي زد — مخزون منخفض: ${items.length} عرض`,
        text: `مرحبًا،\n\nهذه العروض قاربت على النفاد (القطع المتبقية):\n${list}\n\nأضف مخزونًا قبل نفادها:\n${link}\n\nتختار متى يصلك التنبيه في الصفحة نفسها (0 = أبدًا).\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: `Atlas DZ — Stock bas : ${items.length} offre(s)`,
        text: `Bonjour,\n\nCes offres arrivent bientôt en rupture (articles restants) :\n${list}\n\nAjoutez du stock avant la rupture :\n${link}\n\nVous choisissez quand être prévenu sur la même page (0 = jamais).\n\nAtlas DZ`,
      };
}

/** The Atlas DZ team (French, as its space): a shop to call before a customer's order expires. */
export function lateOrderTeamMail(
  to: string,
  order: {
    readonly shop: string;
    readonly phone: string | null;
    readonly ref: string;
    readonly totalDzd: string;
    readonly deadline: string;
    readonly link: string;
  },
): MailMessage {
  return {
    to,
    subject: `Atlas DZ — À appeler : ${order.shop} n’a pas répondu à une commande`,
    text: `Bonjour,\n\nLa boutique « ${order.shop} » n’a pas encore répondu à la commande #${order.ref} (${order.totalDzd} DA). Elle sera annulée le ${order.deadline}.\n\n${order.phone ? `Téléphone de la boutique : ${order.phone}` : 'Cette boutique n’a enregistré aucun téléphone.'}\n${order.link}\n\nAtlas DZ`,
  };
}

/** The shop: a parcel the customer did not take is still not back (owner, 2026-12-24). */
export function lateReturnMail(
  to: string,
  locale: Locale,
  parcel: { readonly ref: string; readonly carrier: string; readonly days: number },
  link: string,
): MailMessage {
  const { ref, carrier, days } = parcel;
  if (locale === 'en')
    return {
      to,
      subject: `Atlas DZ — Parcel #${ref} is still not back`,
      text: `Hello,\n\nThe parcel of order #${ref} (${carrier}) was not delivered ${days} days ago and is not marked as received.\n\nIf you have it, put its products back in stock. If not, claim it from the carrier:\n${link}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: `أطلس دي زد — الطرد #${ref} لم يعد بعد`,
        text: `مرحبًا،\n\nطرد الطلب #${ref} (${carrier}) لم يُسلَّم منذ ${days} يومًا ولم يُسجَّل استلامه.\n\nإن كان لديك، أعد منتجاته إلى المخزون. وإلا فطالب به شركة التوصيل:\n${link}\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: `Atlas DZ — Le colis #${ref} n’est pas encore revenu`,
        text: `Bonjour,\n\nLe colis de la commande #${ref} (${carrier}) n’a pas été livré il y a ${days} jours et n’est pas marqué comme reçu.\n\nSi vous l’avez, remettez ses produits en stock. Sinon, réclamez-le au transporteur :\n${link}\n\nAtlas DZ`,
      };
}

/** What a promotion email is about (Seller Center "Mettre en avant"). */
export interface PromotionNotice {
  readonly kind: string;
  readonly title: string | null;
  readonly startsOn: string | null;
  readonly reason: string | null;
  readonly renewed: boolean;
  readonly views: number;
  readonly clicks: number;
  readonly orders: number;
}

const PLACE: Record<string, readonly [string, string, string]> = {
  SEARCH: ['la recherche', 'البحث', 'search'],
  CATEGORY: ['la catégorie', 'الفئة', 'the category'],
  HOME: ['l’accueil', 'الصفحة الرئيسية', 'the home page'],
  SHOP: ['Boutiques à la une', 'متاجر مميّزة', 'Featured shops'],
  PRODUCT: [
    'les fiches produit (« Produits similaires »)',
    'صفحات المنتجات («منتجات مشابهة»)',
    'product pages (“Similar products”)',
  ],
  CART: [
    'le panier (« Vous aimerez aussi »)',
    'السلة («قد يعجبك أيضًا»)',
    'the cart (“You may also like”)',
  ],
  BANNER: ['la bannière de catégorie', 'لافتة الفئة', 'the category banner'],
};

/** A promotion started, was planned, refused, paused (sold out), ends tomorrow or ended. */
export function promotionMail(
  to: string,
  locale: Locale,
  event: string,
  link: string,
  n: PromotionNotice,
): MailMessage | null {
  const i = locale === 'ar' ? 1 : locale === 'en' ? 2 : 0;
  const place = (PLACE[n.kind] ?? PLACE['HOME'] ?? ['', '', ''])[i];
  const what = n.title ?? place;
  const t = (fr: string, ar: string, en: string) => [fr, ar, en][i] ?? fr;
  const results = t(
    `Résultats : ${n.views} vues, ${n.clicks} clics, ${n.orders} commande(s).`,
    `النتائج: ${n.views} مشاهدة، ${n.clicks} نقرة، ${n.orders} طلب.`,
    `Results: ${n.views} views, ${n.clicks} clicks, ${n.orders} order(s).`,
  );
  const sign = t('Atlas DZ', 'أطلس دي زد', 'Atlas DZ');
  const hello = t('Bonjour,', 'مرحبًا،', 'Hello,');
  const body = (subject: string, line: string) => ({
    to,
    subject: `${sign} — ${subject}`,
    text: `${hello}\n\n${line}\n\n${link}\n\n${sign}`,
  });
  switch (event) {
    case 'promotion.started':
      return body(
        t(`Mise en avant démarrée : ${what}`, `بدأ الإبراز: ${what}`, `Promotion started: ${what}`),
        t(
          `« ${what} » est maintenant mis en avant (${place}).`,
          `«${what}» مُبرز الآن (${place}).`,
          `“${what}” is now promoted (${place}).`,
        ),
      );
    case 'promotion.scheduled':
      return body(
        t(
          `Mise en avant validée : ${what}`,
          `تمت الموافقة على الإبراز: ${what}`,
          `Promotion approved: ${what}`,
        ),
        t(
          `« ${what} » démarrera le ${n.startsOn ?? ''}.`,
          `سيبدأ إبراز «${what}» يوم ${n.startsOn ?? ''}.`,
          `“${what}” will start on ${n.startsOn ?? ''}.`,
        ),
      );
    case 'promotion.refused':
      return body(
        t(`Mise en avant refusée : ${what}`, `رُفض الإبراز: ${what}`, `Promotion refused: ${what}`),
        `${t(`« ${what} » n’a pas été validée.`, `لم تتم الموافقة على «${what}».`, `“${what}” was not approved.`)}${
          n.reason ? `\n${t('Raison', 'السبب', 'Reason')} : ${n.reason}` : ''
        }`,
      );
    case 'promotion.paused':
      return body(
        t(
          `Stock épuisé : ${what} n’apparaît plus`,
          `نفد المخزون: «${what}» لم يعد يظهر`,
          `Sold out: ${what} is no longer shown`,
        ),
        t(
          `« ${what} » est épuisé : la mise en avant est en pause et vos jours ne sont pas décomptés. Ajoutez du stock pour réapparaître.`,
          `«${what}» نفد: الإبراز متوقف ولا تُحسب أيامك. أضف مخزونًا ليظهر من جديد.`,
          `“${what}” is sold out: the promotion is paused and your days are not counted. Add stock to show again.`,
        ),
      );
    case 'promotion.ending':
      return body(
        t(`Fin demain : ${what}`, `ينتهي غدًا: ${what}`, `Ends tomorrow: ${what}`),
        `${t(`La mise en avant de « ${what} » se termine demain.`, `ينتهي إبراز «${what}» غدًا.`, `The promotion of “${what}” ends tomorrow.`)}\n${results}\n${t('Renouvelez-la pour rester visible.', 'جدّده لتبقى ظاهرًا.', 'Renew it to stay visible.')}`,
      );
    case 'promotion.ended':
      return body(
        t(`Mise en avant terminée : ${what}`, `انتهى الإبراز: ${what}`, `Promotion ended: ${what}`),
        `${results}\n${
          n.renewed
            ? t(
                'Elle a été renouvelée automatiquement.',
                'تم تجديده تلقائيًا.',
                'It was renewed automatically.',
              )
            : t(
                'Vous pouvez la renouveler en un clic.',
                'يمكنك تجديده بنقرة واحدة.',
                'You can renew it in one click.',
              )
        }`,
      );
    default:
      return null;
  }
}

/** What a bill email is about (Abonnement et factures). */
export interface BillNotice {
  readonly reference: string;
  readonly month: string;
  readonly totalMinor: number;
  readonly commissionMinor: number;
  readonly promotionsMinor: number;
  readonly planMinor: number;
  readonly creditMinor: number;
  readonly dueAt: string;
  readonly paymentDetails: string;
  readonly method: string | null;
  readonly reopened: boolean;
}

/** A bill is ready, due in 3 days, overdue (offers paused) or paid. */
export function billMail(
  to: string,
  locale: Locale,
  event: string,
  link: string,
  n: BillNotice,
): MailMessage | null {
  const i = locale === 'ar' ? 1 : locale === 'en' ? 2 : 0;
  const t = (fr: string, ar: string, en: string) => [fr, ar, en][i] ?? fr;
  const intl = locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-GB' : 'fr-DZ';
  const da = (minor: number) =>
    `${new Intl.NumberFormat(intl, { maximumFractionDigits: 2 }).format(minor / 100)} ${t('DA', 'دج', 'DA')}`;
  const day = new Intl.DateTimeFormat(intl, {
    dateStyle: 'long',
    timeZone: 'Africa/Algiers',
  }).format(new Date(n.dueAt));
  const month = new Intl.DateTimeFormat(intl, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${n.month}-15T12:00:00Z`));
  const sign = t('Atlas DZ', 'أطلس دي زد', 'Atlas DZ');
  const hello = t('Bonjour,', 'مرحبًا،', 'Hello,');
  const pay = n.paymentDetails.trim()
    ? `${t('Pour payer', 'للدفع', 'To pay')} :\n${n.paymentDetails.trim()}`
    : '';
  const body = (subject: string, lines: string[]) => ({
    to,
    subject: `${sign} — ${subject}`,
    text: `${hello}\n\n${lines.filter(Boolean).join('\n')}\n\n${link}\n\n${sign}`,
  });
  switch (event) {
    case 'statement.ready':
      return body(
        t(
          `Votre relevé de ${month} : ${da(n.totalMinor)}`,
          `كشفك لشهر ${month}: ${da(n.totalMinor)}`,
          `Your ${month} statement: ${da(n.totalMinor)}`,
        ),
        [
          t(
            `Mises en avant ${da(n.promotionsMinor)} · Formule ${da(n.planMinor)} · Commission ${da(n.commissionMinor)}.`,
            `الإبراز ${da(n.promotionsMinor)} · الباقة ${da(n.planMinor)} · العمولة ${da(n.commissionMinor)}.`,
            `Promotions ${da(n.promotionsMinor)} · Plan ${da(n.planMinor)} · Commission ${da(n.commissionMinor)}.`,
          ),
          n.creditMinor > 0
            ? t(
                `Crédit publicitaire utilisé : ${da(n.creditMinor)}.`,
                `الرصيد الإعلاني المستعمل: ${da(n.creditMinor)}.`,
                `Advertising credit used: ${da(n.creditMinor)}.`,
              )
            : '',
          t(
            `Référence ${n.reference}, à payer avant le ${day} par CCP, BaridiMob ou virement.`,
            `المرجع ${n.reference}، للدفع قبل ${day} عبر CCP أو بريدي موب أو تحويل.`,
            `Reference ${n.reference}, to pay before ${day} by CCP, BaridiMob or transfer.`,
          ),
          pay,
        ],
      );
    case 'statement.reminder':
      return body(
        t(
          `Rappel : ${da(n.totalMinor)} à payer avant le ${day}`,
          `تذكير: ${da(n.totalMinor)} للدفع قبل ${day}`,
          `Reminder: ${da(n.totalMinor)} to pay before ${day}`,
        ),
        [
          t(
            `Votre relevé ${n.reference} n’est pas encore payé.`,
            `كشفك ${n.reference} لم يُدفع بعد.`,
            `Your statement ${n.reference} is not paid yet.`,
          ),
          t(
            `Sans paiement le ${day}, vos offres seront mises en pause : elles restent enregistrées et reviennent dès le paiement reçu.`,
            `بدون دفع يوم ${day} ستتوقف عروضك مؤقتًا: تبقى محفوظة وتعود فور استلام الدفع.`,
            `Without payment on ${day}, your offers will be paused: they stay saved and come back once payment is received.`,
          ),
          t(
            'Déjà payé ? Répondez avec la référence du versement.',
            'دفعت بالفعل؟ ردّ بمرجع الدفع.',
            'Already paid? Reply with the payment reference.',
          ),
          pay,
        ],
      );
    case 'statement.overdue':
      return body(
        t(
          'Relevé en retard : vos offres sont en pause',
          'كشف متأخر: عروضك متوقفة',
          'Overdue statement: your offers are paused',
        ),
        [
          t(
            `Le relevé ${n.reference} (${da(n.totalMinor)}) n’a pas été payé à temps.`,
            `لم يُدفع الكشف ${n.reference} (${da(n.totalMinor)}) في الوقت.`,
            `Statement ${n.reference} (${da(n.totalMinor)}) was not paid on time.`,
          ),
          t(
            'Vos offres et mises en avant ne sont plus montrées aux clients. Vos commandes en cours continuent.',
            'عروضك وإبرازاتك لم تعد تظهر للزبائن. طلباتك الجارية تستمر.',
            'Your offers and promotions are no longer shown to customers. Your current orders continue.',
          ),
          t(
            'Dès le paiement enregistré par notre équipe, tout réapparaît.',
            'فور تسجيل فريقنا للدفع يعود كل شيء.',
            'As soon as our team records the payment, everything comes back.',
          ),
          pay,
        ],
      );
    case 'statement.paid':
      return body(
        t('Paiement reçu : merci', 'تم استلام الدفع: شكرًا', 'Payment received: thank you'),
        [
          t(
            `Nous avons reçu ${da(n.totalMinor)}${n.method ? ` (${n.method})` : ''} pour le relevé ${n.reference}.`,
            `استلمنا ${da(n.totalMinor)}${n.method ? ` (${n.method})` : ''} للكشف ${n.reference}.`,
            `We received ${da(n.totalMinor)}${n.method ? ` (${n.method})` : ''} for statement ${n.reference}.`,
          ),
          n.reopened
            ? t(
                'Vos offres sont de nouveau visibles.',
                'عروضك ظاهرة من جديد.',
                'Your offers are visible again.',
              )
            : '',
        ],
      );
    default:
      return null;
  }
}

/** « Aide Atlas » (owner, 2026-12-22): the team answered; the text itself stays in Seller Center. */
export function teamTicketReplyMail(
  to: string,
  locale: Locale,
  subject: string,
  link: string,
): MailMessage {
  if (locale === 'en')
    return {
      to,
      subject: `Atlas DZ — The team answered: ${subject}`,
      text: `Hello,\n\nThe Atlas DZ team wrote to you about "${subject}".\nRead and answer in Seller Center › Atlas help:\n${link}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: `أطلس دي زد — ردّ الفريق: ${subject}`,
        text: `مرحبًا،\n\nكتب لك فريق أطلس دي زد بخصوص «${subject}».\nاقرأ الرسالة وردّ عليها في فضاء البائع › مساعدة أطلس:\n${link}\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: `Atlas DZ — L’équipe vous a répondu : ${subject}`,
        text: `Bonjour,\n\nL’équipe Atlas DZ vous a écrit au sujet de « ${subject} ».\nLisez et répondez dans l’Espace vendeur › Aide Atlas :\n${link}\n\nAtlas DZ`,
      };
}

/** « Contactez-nous » (owner, 2026-12-22): the team answered a customer; the text stays on the site. */
export function contactReplyMail(
  to: string,
  locale: Locale,
  subject: string,
  link: string,
): MailMessage {
  if (locale === 'en')
    return {
      to,
      subject: 'Atlas DZ — The team replied to your message',
      text: `Hello,\n\nThe Atlas DZ team replied to your message "${subject}".\nRead and answer it here:\n${link}\n\nAtlas DZ`,
    };
  return locale === 'ar'
    ? {
        to,
        subject: 'أطلس دي زد — ردّ الفريق على رسالتك',
        text: `مرحبًا،\n\nردّ فريق أطلس دي زد على رسالتك «${subject}».\nاقرأ الردّ وأجب هنا:\n${link}\n\nأطلس دي زد`,
      }
    : {
        to,
        subject: 'Atlas DZ — L’équipe a répondu à votre message',
        text: `Bonjour,\n\nL’équipe Atlas DZ a répondu à votre message « ${subject} ».\nLisez et répondez ici :\n${link}\n\nAtlas DZ`,
      };
}
