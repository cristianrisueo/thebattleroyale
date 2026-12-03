// One coherent family of hand-drawn line icons: 24×24 grid, 1.5 stroke,
// square caps, no fills. Weapons plus a few UI glyphs.

import type { ReactNode, SVGProps } from "react";
import type { WeaponIcon as WeaponIconName } from "@/config/weapons";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 24, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden
      {...rest}
    >
      {children}
    </svg>
  );
}

const WEAPON_PATHS: Record<WeaponIconName, ReactNode> = {
  smg: (
    <>
      <path d="M3 9h14v4H3z" />
      <path d="M17 10h4" />
      <path d="M8 13v6h3l1-6" />
      <path d="M13 13l1 3" />
      <path d="M5 9V7h3" />
    </>
  ),
  shotgun: (
    <>
      <path d="M2 10h13" />
      <path d="M2 12.5h13" />
      <path d="M15 9.5h3l4 3.5-1.5 2.5-4-2.5H15z" />
      <path d="M10 12.5v2.5" />
    </>
  ),
  pistol: (
    <>
      <path d="M4 8h15v3.5H4z" />
      <path d="M8 11.5l-1.5 7.5h4l1-5.5h2.5" />
      <path d="M19 9.5h2" />
    </>
  ),
  crossbow: (
    <>
      <path d="M4 7c4 3 12 3 16 0" />
      <path d="M4 7l8 6 8-6" />
      <path d="M12 4v17" />
      <path d="M10 18h4" />
    </>
  ),
  sickle: (
    <>
      <path d="M8 3c7 0 11 6 8 11" />
      <path d="M8 3c5 2 6.5 6 5.5 9.5" />
      <path d="M13.5 12.5l-7.5 8" />
    </>
  ),
  blade: (
    <>
      <path d="M20 3L8 15" />
      <path d="M20 3l-1 4L9 16" />
      <path d="M6 13l5 5" />
      <path d="M8 16l-4 4" />
    </>
  ),
  hatchet: (
    <>
      <path d="M14 3l-9 16" />
      <path d="M12 6.5l5.5 3 2.5-4.5-6-2.5" />
    </>
  ),
  knife: (
    <>
      <path d="M19 4l-8 8 2 2 7-8.5z" />
      <path d="M11 12l-6 6.5 1.5 1.5 6.5-6" />
    </>
  ),
  pick: (
    <>
      <path d="M20 4l-9 9" />
      <path d="M12.5 14.5l-2-2" />
      <path d="M10.5 12.5l-6 6 1.5 1.5 6-6" />
    </>
  ),
  throwing: (
    <>
      <path d="M5 20L12 4" />
      <path d="M12 20V4" />
      <path d="M19 20L12 4" />
      <path d="M4 16h3" />
      <path d="M10.5 16h3" />
      <path d="M17 16h3" />
    </>
  ),
  stun: (
    <>
      <path d="M8 9h8v12H8z" />
      <path d="M10 9V4" />
      <path d="M14 9V4" />
      <path d="M12.5 12l-2 3h3l-2 3" />
    </>
  ),
  gps: (
    <>
      <path d="M8 8h8v13H8z" />
      <path d="M10 11h4v4h-4z" />
      <path d="M12 8V5" />
      <path d="M9 4.5c1.5-1.5 4.5-1.5 6 0" />
      <path d="M10.5 18h3" />
    </>
  ),
  vest: (
    <>
      <path d="M8 3l4 3 4-3 4 3v15H4V6z" />
      <path d="M12 6v15" />
      <path d="M4 12h5" />
      <path d="M15 12h5" />
    </>
  ),
  binoculars: (
    <>
      <circle cx="6.5" cy="15" r="3.5" />
      <circle cx="17.5" cy="15" r="3.5" />
      <path d="M5 11.5L7 5h3l1 6" />
      <path d="M19 11.5L17 5h-3l-1 6" />
      <path d="M10 15h4" />
    </>
  ),
  lid: (
    <>
      <path d="M3 15c0-4 4-7 9-7s9 3 9 7z" />
      <path d="M2 15h20" />
      <path d="M10 8V6h4v2" />
    </>
  ),
  fork: (
    <>
      <path d="M8 3v5c0 2 2 3 4 3s4-1 4-3V3" />
      <path d="M12 3v8" />
      <path d="M12 11v10" />
    </>
  ),
  boomerang: (
    <>
      <path d="M4 18L12 5l8 13" />
      <path d="M4 18l3 1.5L12 11l5 8.5 3-1.5" />
    </>
  ),
  fist: (
    <>
      <path d="M6 10h11a2 2 0 012 2v2a6 6 0 01-6 6h-2a5 5 0 01-5-5z" />
      <path d="M6 10V7h3v3" />
      <path d="M9 10V6h3v4" />
      <path d="M12 10V6h3v4" />
      <path d="M15 10V7h3v3.5" />
    </>
  ),
};

export function WeaponIcon({ icon, ...rest }: IconProps & { icon: WeaponIconName }) {
  return <Svg {...rest}>{WEAPON_PATHS[icon]}</Svg>;
}

export const ALL_WEAPON_ICONS = Object.keys(WEAPON_PATHS) as WeaponIconName[];

export function IconClose(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}
export function IconShuffle(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3 7h4l10 10h4" />
      <path d="M3 17h4l3-3" />
      <path d="M14 10l3-3h4" />
      <path d="M18 4l3 3-3 3" />
      <path d="M18 14l3 3-3 3" />
    </Svg>
  );
}
export function IconEye(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
      <circle cx="12" cy="12" r="2.5" />
    </Svg>
  );
}
export function IconEyeOff(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M2 12s3.5-6 10-6c2 0 3.7.6 5 1.4M22 12s-3.5 6-10 6c-2 0-3.7-.6-5-1.4" />
      <path d="M4 20L20 4" />
    </Svg>
  );
}
export function IconSpeech(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 5h16v11H11l-5 4v-4H4z" />
    </Svg>
  );
}
export function IconArrow(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </Svg>
  );
}
export function IconRerun(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 12a8 8 0 0114-5.3" />
      <path d="M18 3v4h-4" />
      <path d="M20 12a8 8 0 01-14 5.3" />
      <path d="M6 21v-4h4" />
    </Svg>
  );
}
export function IconSkull(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}
