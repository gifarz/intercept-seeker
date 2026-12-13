import React from 'react';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

interface Props {
  size?: number;
}

/**
 * Intercept Brand Mark:
 * Warm organic shield + precision radar crosshair representing calm protection
 * before signing long-tail Solana transactions.
 */
export function BrandLogo({ size = 36 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Defs>
        <LinearGradient
          id="interceptGrad"
          x1="8"
          y1="6"
          x2="56"
          y2="58"
          gradientUnits="userSpaceOnUse"
        >
          <Stop offset="0%" stopColor="#FF9642" />
          <Stop offset="100%" stopColor="#E8641B" />
        </LinearGradient>
      </Defs>

      {/* Rounded squircle badge */}
      <Rect x="2" y="2" width="60" height="60" rx="18" fill="url(#interceptGrad)" />

      {/* Organic shield silhouette */}
      <Path
        d="M32 11L16 17.4V30.8C16 41.3 22.8 50.1 32 53.2C41.2 50.1 48 41.3 48 30.8V17.4L32 11Z"
        fill="rgba(255,255,255,0.16)"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />

      {/* Precision intercept crosshair */}
      <Circle cx="32" cy="31" r="8.2" stroke="#FFFFFF" strokeWidth="2.4" />
      <Path
        d="M32 19.5V23.2M32 38.8V42.5M20.5 31H24.2M39.8 31H43.5"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Calm sun-gold center pulse */}
      <Circle cx="32" cy="31" r="3.4" fill="#FFD15C" />
    </Svg>
  );
}
