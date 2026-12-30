import { View } from 'react-native';

import { MyGuideCard } from '@/components/GuideProfile';
import { GuideCompanies } from '@/components/MyCompaniesCard';
import { Page } from '@/components/Page';
import { SignedOut } from '@/components/SignedOut';
import { TopBar } from '@/components/TopBar';
import { Loading, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { space, useWide } from '@/theme';

/**
 * A Guide's own page: add a licence, then answer invites, see offers, treks
 * they guide and the companies they work with. The Guide dashboard grows here.
 */
export default function GuidePage() {
  const { userId, profile, ready } = useAuth();
  const wide = useWide();

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Guide dashboard" />
      <Page maxWidth={760}>
        {!ready ? (
          <Loading />
        ) : !userId || !profile ? (
          <SignedOut title="For licensed guides" body="Sign in to add your guide licence. Then you can offer to guide treks, and Hosts can invite you." />
        ) : (
          <View style={{ gap: space[6], paddingTop: wide ? space[6] : space[2] }}>
            <T v="h1" accessibilityRole="header">
              Guide dashboard
            </T>
            <MyGuideCard profile={profile} startOpen />
            <GuideCompanies userId={userId} />
          </View>
        )}
      </Page>
    </View>
  );
}
