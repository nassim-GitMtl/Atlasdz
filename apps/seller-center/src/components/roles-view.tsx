import type { RoleSpace } from '@atlas/contracts';
import { RemoveRoleForm, RoleEditor } from '@/components/role-forms';
import { ServiceState } from '@/components/states';
import { lang, type Locale } from '@/lib/i18n';
import { featureGroups, featureName, roleName } from '@/lib/role-copy';
import { listRoles, RolesApiError } from '@/lib/roles';

/**
 * Roles of a team (approved layout, 2026-12-09): the fixed full role, the default role, then
 * custom roles with what each allows; custom roles open to edit; a form makes a new one.
 */
export async function RolesView({
  space,
  token,
  locale,
  retryPath,
}: {
  readonly space: RoleSpace;
  readonly token: string;
  readonly locale: Locale;
  readonly retryPath: string;
}) {
  const result = await listRoles(space, token)
    .then((data) => ({ data, error: undefined }))
    .catch((error: unknown) => ({ data: undefined, error }));
  if (!result.data) {
    if (result.error instanceof RolesApiError && result.error.code === 'forbidden')
      return (
        <p className="notice" role="status">
          {space === 'staff'
            ? lang(
                locale,
                'Réservé à l’administrateur.',
                'مخصص للمسؤول.',
                'For the administrator only.',
              )
            : lang(
                locale,
                'Réservé au propriétaire de la boutique.',
                'مخصص لمالك المتجر.',
                'For the shop owner only.',
              )}
        </p>
      );
    return <ServiceState error={result.error} locale={locale} retryPath={retryPath} />;
  }
  const { features, items } = result.data;
  const order = featureGroups(space, locale).flatMap((group) => group.keys);
  return (
    <div className="roles-layout">
      <section
        className="panel"
        aria-label={lang(locale, 'Rôles de l’équipe', 'أدوار الفريق', 'Team roles')}
      >
        <div className="panel-head">
          <h2>{lang(locale, 'Rôles', 'الأدوار', 'Roles')}</h2>
          <span>{items.length}</span>
        </div>
        <ul className="role-list">
          {items.map((role) => {
            const name = roleName(space, role, locale);
            const allowed = order.filter((key) => role.grants[key] && role.grants[key] !== 'NONE');
            return (
              <li key={role.id ?? 'full'} className="role-card">
                <div className="role-card__head">
                  <strong>{name}</strong>
                  <span
                    className={`badge badge--plain ${role.kind === 'FULL' ? 'badge--action' : ''}`}
                  >
                    {role.kind === 'FULL'
                      ? lang(
                          locale,
                          'Accès complet · fixe',
                          'وصول كامل · ثابت',
                          'Full access · fixed',
                        )
                      : role.kind === 'DEFAULT'
                        ? lang(locale, 'Par défaut · fixe', 'افتراضي · ثابت', 'Default · fixed')
                        : lang(locale, 'Personnalisé', 'مخصص', 'Custom')}
                  </span>
                  <span className="muted">
                    {role.members}{' '}
                    {role.members === 1
                      ? lang(locale, 'membre', 'عضو', 'member')
                      : lang(locale, 'membres', 'أعضاء', 'members')}
                  </span>
                </div>
                {role.kind === 'FULL' ? (
                  <p className="muted">
                    {lang(
                      locale,
                      'Tout, y compris l’équipe et les rôles.',
                      'كل شيء، بما في ذلك الفريق والأدوار.',
                      'Everything, including the team and roles.',
                    )}
                  </p>
                ) : (
                  <ul className="role-chips">
                    {allowed.map((key) => (
                      <li key={key} className={role.grants[key] === 'EDIT' ? 'is-edit' : ''}>
                        {featureName(space, key, locale)} ·{' '}
                        {role.grants[key] === 'EDIT'
                          ? lang(locale, 'Modifier', 'تعديل', 'Edit')
                          : lang(locale, 'Voir', 'عرض', 'View')}
                      </li>
                    ))}
                  </ul>
                )}
                {role.kind === 'CUSTOM' && role.id && (
                  <details className="role-card__edit">
                    <summary>
                      {lang(locale, 'Modifier ce rôle', 'تعديل هذا الدور', 'Edit this role')}
                    </summary>
                    <RoleEditor space={space} locale={locale} features={features} role={role} />
                    {role.members === 0 ? (
                      <RemoveRoleForm space={space} id={role.id} name={name} locale={locale} />
                    ) : (
                      <p className="muted">
                        {lang(
                          locale,
                          'Pour supprimer ce rôle, donnez d’abord un autre rôle à ses membres.',
                          'لحذف هذا الدور، امنح أعضاءه دورًا آخر أولًا.',
                          'To remove this role, give its members another role first.',
                        )}
                      </p>
                    )}
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="panel panel--pad" aria-labelledby="role-new">
        <h2 id="role-new" className="panel-title">
          {lang(locale, 'Nouveau rôle', 'دور جديد', 'New role')}
        </h2>
        <p className="muted">
          {lang(
            locale,
            '« Voir » ouvre la page ; « Modifier » permet d’y faire des changements. Un membre n’a qu’un rôle.',
            '«عرض» يفتح الصفحة؛ «تعديل» يسمح بإجراء تغييرات فيها. لكل عضو دور واحد.',
            '“View” opens the page; “Edit” allows changes there. A member has one role.',
          )}
        </p>
        <RoleEditor space={space} locale={locale} features={features} />
      </section>
    </div>
  );
}
