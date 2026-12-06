export type AvatarId = "lara" | "elizabeth";

export interface AvatarOption {
  id: AvatarId;
  name: string;
  role: string;
  modelUrl: string;
  format: "VRM" | "GLB";
  recommended?: boolean;
  capabilities: {
    lipSync: boolean;
    eyeBlink: boolean;
    humanAnimations: boolean;
  };
  description: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  {
    id: "lara",
    name: "Asha (Lara VRM)",
    role: "Human-like AI Receptionist",
    modelUrl: "/lara.vrm",
    format: "VRM",
    recommended: true,
    capabilities: {
      lipSync: true,
      eyeBlink: true,
      humanAnimations: true,
    },
    description:
      "Full humanoid VRM character with real-time audio lip sync, natural blinking, smiling expressions, and Mixamo idle/greeting/thankful body animations.",
  },
  {
    id: "elizabeth",
    name: "Elizabeth (3D GLB)",
    role: "Static 3D Character Model",
    modelUrl: "/elizabeth_female_3_d_character.glb",
    format: "GLB",
    recommended: false,
    capabilities: {
      lipSync: false,
      eyeBlink: false,
      humanAnimations: false,
    },
    description:
      "Static 3D GLB mesh without skeletal bones or facial blendshapes. Uses gentle procedural breathing and head-nod motion only (no lip sync).",
  },
];

export const DEFAULT_AVATAR_ID: AvatarId = "lara";

export function getAvatarById(id: string | null | undefined): AvatarOption {
  return (
    AVATAR_OPTIONS.find((item) => item.id === id) ??
    AVATAR_OPTIONS[0]
  );
}
