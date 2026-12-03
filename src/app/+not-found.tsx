import { router } from 'expo-router';
import { View } from 'react-native';

import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Button, Empty } from '@/components/ui';
import { clearFilters } from '@/lib/filters';
import { space } from '@/theme';

/** Any address that is not a screen. */
export default function NotFound() {
  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Not found" />
      <Page maxWidth={720}>
        <View style={{ paddingTop: space[8] }}>
          <Empty
            title="There is nothing here"
            body="The link may be old or mistyped. The treks that are coming up are all on the first page."
            action={
              <Button
                label="See the treks"
                onPress={() => {
                  clearFilters();
                  router.replace('/');
                }}
              />
            }
          />
        </View>
      </Page>
    </View>
  );
}
