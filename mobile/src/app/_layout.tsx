import { LocaleProvider, Stack, useSegments } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AnimatedSplash } from '@/components/animated-splash';
import { NotificationBell, NotificationCenter } from '@/components/notification-center';
import { HeaderActions } from '@/components/space-pill';
import { AddedPopup } from '@/components/added-popup';
import { PriceAlertPopup } from '@/components/price-alert-popup';
import { PushNotifications } from '@/components/push-notifications';
import { ShopTabBar } from '@/components/shop-tab-bar';
import { CartProvider } from '@/lib/cart';
import { fontFiles, fontFor } from '@/lib/fonts';
import { I18nProvider, useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { endOpening } from '@/lib/opening';
import { HiddenProvider } from '@/lib/hidden';
import { LibraryProvider } from '@/lib/library';
import { SessionProvider, useSession } from '@/lib/session';
import { colors } from '@/lib/theme';

void SplashScreen.preventAutoHideAsync();

function Navigator() {
  const { t, rtl, locale } = useI18n();
  const session = useSession();
  // Navy headers (redesign 2026-12-12): light status bar, except in the seller workspace.
  const segment = useSegments()[0];
  const onTabs = segment === '(tabs)';
  // Sellers get the seller workspace; everyone else (signed in or not) the shop.
  const seller = session.status === 'signedIn' && session.actor === 'seller';
  // Links (and a restart in seller mode) are resolved once the saved session is known.
  // A font that fails to load falls back to the system font rather than blocking the app.
  const [fontsLoaded, fontError] = useFonts(fontFiles);
  const loading = session.status === 'loading' || (!fontsLoaded && !fontError);
  // Fennou's opening covers the wait, then fades into the app.
  const [splashGone, setSplashGone] = useState(false);
  const hideSplash = useCallback(() => {
    setSplashGone(true);
    endOpening();
  }, []);
  // The key keeps the same opening when the app appears under it (it would start over otherwise).
  const splash = splashGone ? null : (
    <AnimatedSplash key="splash" done={!loading} onGone={hideSplash} />
  );
  if (loading) return splash;
  return (
    <>
      <LocaleProvider direction={rtl ? 'rtl' : 'ltr'}>
        <PushNotifications />
        <PriceAlertPopup />
        <AddedPopup />
        <NotificationCenter>
          <View style={{ flex: 1 }}>
            <Stack
              screenOptions={{
                // Navy header on every screen, as on the website (redesign 2026-12-12).
                headerStyle: { backgroundColor: colors.navy },
                headerShadowVisible: false,
                headerTintColor: '#fff',
                // White clock and battery on the navy header: on iPhone each screen sets its own.
                statusBarStyle: 'light',
                headerTitleStyle: { fontFamily: fontFor(700, rtl), color: '#fff', fontSize: 17 },
                headerBackTitle: t.common.back,
                contentStyle: { backgroundColor: colors.cream },
                // The notifications bell on every client screen (owner, 2026-12-18).
                // The space pill everywhere (owner, 2026-12-19), with the bell for clients and
                // shops (owner, 2026-12-20).
                // Inner screens: the pill shows only its icon, so titles fit (owner, 2026-12-21).
                headerRight: () => <HeaderActions compact bell={<NotificationBell />} />,
              }}
            >
              <Stack.Protected guard={!seller}>
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="checkout/index" options={{ title: t.checkout.title }} />
                <Stack.Screen name="checkout/[quoteId]" options={{ title: t.review.title }} />
                <Stack.Screen name="order/[orderId]" options={{ title: t.order.title }} />
                <Stack.Screen
                  name="rate/[sellerOrderId]"
                  options={{ title: t.reviews.rateTitle }}
                />
                <Stack.Screen name="addresses" options={{ title: t.addresses.title }} />
                <Stack.Screen
                  name="flash"
                  options={{ title: say(locale, ['Promotions', 'العروض', 'Deals']) }}
                />
                <Stack.Screen
                  name="following"
                  options={{
                    title: say(locale, [
                      'Boutiques suivies',
                      'المتاجر المتابَعة',
                      'Followed shops',
                    ]),
                  }}
                />
                <Stack.Screen
                  name="lists"
                  options={{ title: say(locale, ['Mes listes', 'قوائمي', 'My lists']) }}
                />
                <Stack.Screen
                  name="import-request"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'طلب استيراد'
                        : locale === 'en'
                          ? 'Import request'
                          : 'Demande d’importation',
                  }}
                />
                <Stack.Screen name="alerts" options={{ title: t.account.stockAlerts }} />
                <Stack.Screen name="phone" options={{ title: t.phone.title }} />
                <Stack.Screen name="delete-account" options={{ title: t.deleteAccount.title }} />
                <Stack.Screen name="seller-register" options={{ title: t.register.title }} />
              </Stack.Protected>
              <Stack.Protected guard={seller}>
                <Stack.Screen
                  name="(seller)"
                  options={{ headerShown: false, statusBarStyle: 'dark' }}
                />
                <Stack.Screen name="seller/order/[id]" options={{ title: t.order.title }} />
                <Stack.Screen
                  name="seller/help/index"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'مساعدة أطلس'
                        : locale === 'en'
                          ? 'Atlas help'
                          : 'Aide Atlas',
                  }}
                />
                <Stack.Screen
                  name="seller/help/new"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'طلب جديد'
                        : locale === 'en'
                          ? 'New request'
                          : 'Nouvelle demande',
                  }}
                />
                <Stack.Screen
                  name="seller/help/[id]"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'مساعدة أطلس'
                        : locale === 'en'
                          ? 'Atlas help'
                          : 'Aide Atlas',
                  }}
                />
                <Stack.Screen
                  name="seller/order/new"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'طلب جديد'
                        : locale === 'en'
                          ? 'New order'
                          : 'Nouvelle commande',
                  }}
                />
                <Stack.Screen
                  name="seller/order-edit/[id]"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'تعديل الطلب'
                        : locale === 'en'
                          ? 'Edit the order'
                          : 'Modifier la commande',
                  }}
                />
                <Stack.Screen name="seller/product/new" options={{ title: t.catalog.newProduct }} />
                <Stack.Screen name="seller/product/[id]" options={{ title: t.catalog.products }} />
                <Stack.Screen name="seller/offer/[id]" options={{ title: t.catalog.offers }} />
                <Stack.Screen name="seller/quick" options={{ title: t.catalog.quickUpdate }} />
                <Stack.Screen name="seller/questions" options={{ title: t.seller.questions }} />
                <Stack.Screen name="seller/delivery" options={{ title: t.seller.delivery }} />
                <Stack.Screen
                  name="seller/delivery-wilaya/[id]"
                  options={{ title: t.seller.delivery }}
                />
                <Stack.Screen name="seller/coupons" options={{ title: t.coupons.title }} />
                <Stack.Screen
                  name="seller/promotions"
                  options={{ title: say(locale, ['Promotions', 'التخفيضات', 'Sales']) }}
                />
                <Stack.Screen
                  name="seller/promote"
                  options={{
                    title: say(locale, ['Mettre en avant', 'إبراز المنتجات', 'Promote']),
                  }}
                />
                <Stack.Screen
                  name="seller/billing"
                  options={{
                    title: say(locale, [
                      'Abonnement et factures',
                      'الاشتراك والفواتير',
                      'Plan and bills',
                    ]),
                  }}
                />
                <Stack.Screen name="seller/team" options={{ title: t.team.title }} />
                <Stack.Screen name="seller/reviews" options={{ title: t.reviews.title }} />
                <Stack.Screen name="seller/preorders" options={{ title: t.seller.preorders }} />
                <Stack.Screen
                  name="seller/accounts"
                  options={{ title: say(locale, ['Bilan', 'الحصيلة', 'Accounts']) }}
                />
                <Stack.Screen
                  name="seller/costs"
                  options={{
                    title: say(locale, ['Prix d’achat', 'أسعار الشراء', 'Purchase prices']),
                  }}
                />
                <Stack.Screen
                  name="seller/returns"
                  options={{ title: say(locale, ['Retours', 'المرتجعات', 'Returns']) }}
                />
                <Stack.Screen
                  name="seller/phones"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'هواتف المتجر'
                        : locale === 'en'
                          ? 'Shop phones'
                          : 'Téléphones de la boutique',
                  }}
                />
                <Stack.Screen
                  name="seller/socials"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'مواقع التواصل'
                        : locale === 'en'
                          ? 'Social networks'
                          : 'Réseaux sociaux',
                  }}
                />
                <Stack.Screen
                  name="seller/offices"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'مكاتب الشحن'
                        : locale === 'en'
                          ? 'Shipping offices'
                          : 'Bureaux d’expédition',
                  }}
                />
                <Stack.Screen
                  name="seller/whatsapp"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'واتساب المتجر'
                        : locale === 'en'
                          ? 'Shop WhatsApp'
                          : 'WhatsApp de la boutique',
                  }}
                />
                <Stack.Screen
                  name="seller/legal"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'المعلومات القانونية'
                        : locale === 'en'
                          ? 'Legal details'
                          : 'Informations légales',
                  }}
                />
                <Stack.Screen
                  name="seller/profile"
                  options={{
                    title:
                      locale === 'ar'
                        ? 'تقديم المتجر'
                        : locale === 'en'
                          ? 'Shop presentation'
                          : 'Présentation de la boutique',
                  }}
                />
              </Stack.Protected>
              <Stack.Screen
                name="login"
                options={{ presentation: 'modal', title: t.login.title }}
              />
              <Stack.Screen
                name="space"
                options={{ presentation: 'modal', title: t.login.switchTitle }}
              />
              <Stack.Screen name="product/[slug]" options={{ title: '' }} />
              <Stack.Screen name="store/[slug]" options={{ title: '' }} />
              <Stack.Screen name="reviews/[slug]" options={{ title: t.reviews.title }} />
              <Stack.Screen name="notifications" options={{ title: t.notifications.title }} />
              <Stack.Screen
                name="messages/index"
                options={{ title: locale === 'ar' ? 'الرسائل' : 'Messages' }}
              />
              <Stack.Screen
                name="messages/chat"
                options={{ title: locale === 'ar' ? 'الرسائل' : 'Messages' }}
              />
              <Stack.Screen
                name="messages/[sellerOrderId]"
                options={{ title: locale === 'ar' ? 'الرسائل' : 'Messages' }}
              />
              <Stack.Screen name="support/index" options={{ title: t.support.title }} />
              <Stack.Screen name="support/new" options={{ title: t.support.newTitle }} />
              <Stack.Screen name="support/[caseId]" options={{ title: t.support.title }} />
              {/* « Contactez-nous » (owner, 2026-12-22). */}
              <Stack.Screen
                name="contact/index"
                options={{
                  title:
                    locale === 'ar'
                      ? 'اتصل بنا'
                      : locale === 'en'
                        ? 'Contact us'
                        : 'Contactez-nous',
                }}
              />
              <Stack.Screen
                name="contact/new"
                options={{
                  title:
                    locale === 'ar'
                      ? 'رسالة جديدة'
                      : locale === 'en'
                        ? 'New message'
                        : 'Nouveau message',
                }}
              />
              <Stack.Screen
                name="contact/[id]"
                options={{
                  title:
                    locale === 'ar' ? 'فريق أطلس' : locale === 'en' ? 'Atlas team' : 'Équipe Atlas',
                }}
              />
              <Stack.Screen name="sessions" options={{ title: t.sessions.title }} />
              <Stack.Screen
                name="finish-account"
                options={{ title: say(locale, ['Mon compte', 'حسابي', 'My account']) }}
              />
              <Stack.Screen name="blocked" options={{ title: t.moderation.listTitle }} />
              <Stack.Screen name="change-password" options={{ title: t.changePassword.title }} />
              <Stack.Screen name="+not-found" options={{ headerShown: false }} />
            </Stack>
          </View>
          {/* The shop tabs stay under every client screen (owner, 2026-12-17). */}
          {!seller && !onTabs ? <ShopTabBar /> : null}
        </NotificationCenter>
        <StatusBar style={segment === '(seller)' ? 'dark' : 'light'} />
      </LocaleProvider>
      {splash}
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <SessionProvider>
          <HiddenProvider>
            <LibraryProvider>
              <CartProvider>
                <Navigator />
              </CartProvider>
            </LibraryProvider>
          </HiddenProvider>
        </SessionProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
