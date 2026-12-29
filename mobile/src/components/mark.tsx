import { Animated, useColorScheme } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { brand } from '@/lib/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
/** Panjang garis huruf R, dipakai untuk animasi menggambarnya. */
const LENGTH = 1422;

/** Logo 2D. `drawn` (0 sampai 1) menggambar garisnya; bentuknya sama dengan design/logo/recapp-2d-mark.svg. */
export function Mark({ size, drawn, pulse }: { size: number; drawn?: Animated.Value; pulse?: Animated.Value }) {
  const ink = useColorScheme() === 'dark' ? brand.paper : brand.ink;
  const line = { d: 'M330 780V415A165 165 0 1 1 495 580L690 780', fill: 'none', stroke: ink, strokeWidth: 118, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" accessible accessibilityRole="image" accessibilityLabel="Recapp logo">
      <G transform="translate(512 512) scale(1.12) translate(-510 -515)">
        {drawn ? (
          <AnimatedPath
            {...line}
            strokeDasharray={[LENGTH, LENGTH * 2]}
            // Garis dimulai sedikit sebelum nol, agar ujung bulatnya tidak terlihat sebelum digambar.
            strokeDashoffset={drawn.interpolate({ inputRange: [0, 1], outputRange: [LENGTH + 1, 0] })}
            strokeOpacity={drawn.interpolate({ inputRange: [0, 0.001, 1], outputRange: [0, 1, 1] })}
          />
        ) : (
          <Path {...line} />
        )}
        <AnimatedCircle cx={495} cy={415} r={pulse ? pulse.interpolate({ inputRange: [0, 1], outputRange: [62, 84] }) : 62} fill={brand.dot} />
      </G>
    </Svg>
  );
}
