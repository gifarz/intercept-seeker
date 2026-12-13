import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

interface IconProps {
  color: string;
  size?: number;
}

export function InterceptIcon({ color, size = 18 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="8" stroke={color} strokeWidth="2.2" />
      <Circle cx="12" cy="12" r="3" fill={color} />
      <Path d="M12 2V5M12 19V22M2 12H5M19 12H22" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    </Svg>
  );
}

export function RadarIcon({ color, size = 18 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 20C16.4183 20 20 16.4183 20 12C20 7.58172 16.4183 4 12 4C7.58172 4 4 7.58172 4 12C4 16.4183 7.58172 20 12 20Z" stroke={color} strokeWidth="2.2" />
      <Path d="M12 16C14.2091 16 16 14.2091 16 12C16 9.79086 14.2091 8 12 8C9.79086 8 8 9.79086 8 12C8 14.2091 9.79086 16 12 16Z" stroke={color} strokeWidth="2" />
      <Path d="M12 12L17.5 6.5" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    </Svg>
  );
}

export function GuardIcon({ color, size = 18 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3L4.5 6.2V11.5C4.5 16.3 7.7 20.5 12 22C16.3 20.5 19.5 16.3 19.5 11.5V6.2L12 3Z"
        stroke={color}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <Path
        d="M9 12.2L11 14.2L15.2 10"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function WalletTrackIcon({ color, size = 18 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 7.5C4 5.84315 5.34315 4.5 7 4.5H17C18.6569 4.5 20 5.84315 20 7.5V16.5C20 18.1569 18.6569 19.5 17 19.5H7C5.34315 19.5 4 18.1569 4 16.5V7.5Z"
        stroke={color}
        strokeWidth="2.2"
      />
      <Path
        d="M15 12H20"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <Circle cx="15.5" cy="12" r="1.4" fill={color} />
    </Svg>
  );
}
