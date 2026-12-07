export type AvatarId = "asha-gif" | "lara" | "stork-c" | "anam" | "elizabeth";

export interface AvatarOption {
  id: AvatarId;
  name: string;
  role: string;
  modelUrl: string;
  format: "GIF" | "VRM" | "SDK" | "ANAM" | "GLB";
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
    id: "asha-gif",
    name: "Asha (Animated GIF)",
    role: "Context-Aware Receptionist Avatar",
    modelUrl: "/avatars/asha-gif/idle standing.gif",
    format: "GIF",
    recommended: true,
    capabilities: {
      lipSync: true,
      eyeBlink: true,
      humanAnimations: true,
    },
    description:
      "Looping animated receptionist GIFs matched to each consultation step: greeting, name, age, weight, symptoms, duration, BP/sugar/allergy, doctor suggestion, and thank you.",
  },
  {
    id: "lara",
    name: "Asha (Lara VRM)",
    role: "3D Humanoid AI Receptionist",
    modelUrl: "/lara.vrm",
    format: "VRM",
    recommended: false,
    capabilities: {
      lipSync: true,
      eyeBlink: true,
      humanAnimations: true,
    },
    description:
      "Full humanoid VRM character with real-time audio lip sync, natural blinking, smiling expressions, and Mixamo idle/greeting/thankful body animations.",
  },
  {
    id: "stork-c",
    name: "Asha (StorkLive C)",
    role: "Live Talking Head Avatar",
    modelUrl: "stork-live:c",
    format: "SDK",
    recommended: false,
    capabilities: {
      lipSync: true,
      eyeBlink: true,
      humanAnimations: true,
    },
    description:
      "StorkLive real-time talking avatar ('c') driven directly by Gemini 24 kHz PCM MediaStream audio for natural lip sync and expressions.",
  },
  {
    id: "anam",
    name: "Asha (Anam AI Full View)",
    role: "Full-Screen Photorealistic Persona",
    modelUrl: "anam:3204569f-300f-5b11-90b8-a8891d47ace1",
    format: "ANAM",
    recommended: false,
    capabilities: {
      lipSync: true,
      eyeBlink: true,
      humanAnimations: true,
    },
    description:
      "Full-view photorealistic Anam AI video persona streamed via @anam-ai/js-sdk using server-minted session tokens.",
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

export const DEFAULT_AVATAR_ID: AvatarId = "asha-gif";

export function getAvatarById(id: string | null | undefined): AvatarOption {
  return (
    AVATAR_OPTIONS.find((item) => item.id === id) ??
    AVATAR_OPTIONS[0]
  );
}
