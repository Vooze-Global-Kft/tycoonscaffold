/**
 * The kit's review screen in the web preview (`?view=merge-pop`): every tone, size and part of the
 * tactile kit on one page, merged into the mode's dev views by src/modes/merge/devViews.web.ts.
 * Web only: only devViews.web.ts imports this file. The labels here are the code's own identifiers
 * and sample words for looking at letterforms, not words the game shows a player.
 */
import { useFonts } from 'expo-font';
import type { ComponentType } from 'react';
import { ScrollView, View } from 'react-native';
import { baseGame, gameAssets } from '../../../config/game';
import { DISPLAY_FONT } from '../../theme';
import { PopButton, PopSquare } from './PopButton';
import { Badge, Flag, Heading, Meter, Plate, Well } from './PopPanel';
import { Body, PopText } from './PopText';
import { POP, type Tone } from './tokens';

const TONE_LIST: Tone[] = ['gold', 'jade', 'sky', 'plum', 'ember', 'night', 'slate'];

function PopGallery() {
  const key = baseGame.theme.displayFont;
  const src = key ? gameAssets[key] : undefined;
  useFonts(src ? { [DISPLAY_FONT]: src } : {});
  return (
    <ScrollView style={{ flex: 1, backgroundColor: POP.night }} contentContainerStyle={{ padding: 16, gap: 14, maxWidth: 420 }}>
      <PopText size={30} align="left">
        merge-pop
      </PopText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        {[34, 24, 18, 14, 11].map((s) => (
          <PopText key={s} size={s} color={s === 24 ? POP.gold : POP.white}>
            {`4.67K ${s}`}
          </PopText>
        ))}
      </View>
      <Plate color={POP.panel} lip={POP.panelDeep} radius={18} inner={{ padding: 12, gap: 10 }}>
        <Heading label="tones, md" />
        {TONE_LIST.map((t) => (
          <PopButton key={t} tone={t} label={t} onPress={() => {}} price={t === 'gold' ? { icon: 'art:coin', text: '2.05K' } : undefined} sub={t === 'sky' ? 'sub line: what it gives' : undefined} enabled={t !== 'slate'} shine={t === 'gold'} />
        ))}
        <Heading label="sizes" />
        <PopButton size="lg" tone="jade" label="lg collect" icon="art:coin" onPress={() => {}} pulse />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PopButton size="sm" tone="gold" label="sm" price={{ icon: 'art:coin', text: '120' }} onPress={() => {}} />
          </View>
          <View style={{ flex: 1 }}>
            <PopButton size="sm" tone="plum" label="sm long label here" onPress={() => {}} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <PopSquare label="close" tone="ember" onPress={() => {}}>
            <PopText size={20}>×</PopText>
          </PopSquare>
          <PopSquare label="icon" icon="art:basket" onPress={() => {}} size={48} />
          <Badge count={3} />
          <Badge count={12} tone="jade" />
          <Flag label="NEW" />
          <Flag label="FREE" tone="jade" />
          <Flag label="ONE TIME" tone="plum" />
        </View>
        <Heading label="well, meter, card" />
        <Well style={{ paddingHorizontal: 12, paddingVertical: 4, alignSelf: 'flex-start' }}>
          <PopText size={18} color={POP.gold}>
            11.56K
          </PopText>
        </Well>
        <Meter value={3} of={10} />
        <Meter value={8} of={10} tone="jade" />
        <Plate inner={{ padding: 10, gap: 6 }}>
          <PopText size={16} align="left">
            card title
          </PopText>
          <Body size={13} color={POP.paperSoft}>
            Running text of the kit: a sentence about what this does, in the system face.
          </Body>
          <PopButton tone="gold" label="Level up" price={{ icon: 'art:coin', text: '4.02K' }} onPress={() => {}} />
        </Plate>
      </Plate>
    </ScrollView>
  );
}

export const popDevViews: Record<string, ComponentType> = { 'merge-pop': PopGallery };
