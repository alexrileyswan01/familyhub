import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Button, Card, Screen, SectionHeader } from '@/components/ui';
import { toast } from '@/components/Toast';
import { haptics } from '@/services/haptics';
import { RetailerAdapter, retailerList } from '@/services/retailers';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { colors, radius, spacing, type } from '@/theme';

export default function ConnectedAccountsScreen() {
  const me = useCurrentUser();
  const allAccounts = useAppStore((s) => s.accounts); // select stable refs, filter outside (zustand v5)
  const accounts = allAccounts.filter((a) => a.userId === me?.id);
  const { upsertAccount, removeAccount, addIdea } = useAppStore();
  const [busy, setBusy] = useState<string | null>(null);

  const connect = async (r: RetailerAdapter) => {
    if (!me) return;
    setBusy(r.id);
    try {
      upsertAccount(await r.connect(me.id));
      haptics.success();
      toast(`${r.name} connected (sandbox)`, 'success');
    } catch {
      toast(`Couldn’t connect ${r.name}. Try again in a moment.`, 'warn');
    } finally { setBusy(null); }
  };

  const importList = async (r: RetailerAdapter) => {
    const acc = accounts.find((a) => a.retailer === r.id);
    if (!acc || !me) return;
    setBusy(r.id);
    try {
      const items = await r.importWishlist(acc);
      items.forEach((it) => addIdea({ ...it, forMemberId: me.id, retailer: r.id, purchased: false }));
      upsertAccount({ ...acc, lastImportAt: new Date().toISOString() });
      haptics.success();
      toast(`Added ${items.length} items to your wishlist`, 'success');
    } catch {
      toast('Import didn’t work this time. Your wishlist is unchanged.', 'warn');
    } finally { setBusy(null); }
  };

  return (
    <Screen edges={[]}>
      <Text style={[type.body, { marginBottom: spacing.md }]}>
        Link a store to bring wishlist items into FamilyHub. You can also paste any product link when adding a gift idea.
      </Text>
      <SectionHeader title="Stores" />
      {retailerList.map((r, i) => {
        const acc = accounts.find((a) => a.retailer === r.id);
        return (
          <Card key={r.id} index={i}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md }}>
              <View style={{ width: 48, height: 48, borderRadius: radius.sm, backgroundColor: r.brandColor, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 24 }}>{r.emoji}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={type.h2}>{r.name}</Text>
                <Text style={type.small}>{acc ? `Connected${acc.status === 'sandbox' ? ' · sandbox data' : ''}${acc.lastImportAt ? ' · imported' : ''}` : 'Not connected'}</Text>
              </View>
            </View>
            {acc ? (
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Button small label="Import wishlist" icon="download-outline" loading={busy === r.id} onPress={() => importList(r)} style={{ flex: 1 }} />
                <Button small label="Disconnect" variant="secondary" onPress={() => Alert.alert(`Disconnect ${r.name}?`, 'Imported ideas stay on your wishlist.', [
                  { text: 'Cancel', style: 'cancel' }, { text: 'Disconnect', onPress: () => removeAccount(acc.id) },
                ])} />
              </View>
            ) : <Button small label={`Connect ${r.name}`} loading={busy === r.id} onPress={() => connect(r)} />}
          </Card>
        );
      })}
      <View style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.md }}>
        <Text style={type.label}>About store connections</Text>
        <Text style={[type.small, { marginTop: 4 }]}>
          Amazon and Target don’t offer public sign-in for wishlists yet, so these connections use sample data for now.
          Product links you paste work for real and open straight in the store app.
        </Text>
      </View>
    </Screen>
  );
}
