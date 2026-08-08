import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  future: {
    // hover: utilities only apply on devices that truly support hover, so taps on
    // iOS/touch don't leave elements stuck in their hover state.
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      colors: {
        navy: "#002D58",
        gold: "#FACC15",
        backgroundLight: "#F8F9FA",
      },
      boxShadow: {
        panel: "0 18px 45px rgba(0, 45, 88, 0.16)",
      },
      keyframes: {
        "call-pulse": {
          "0%, 100%": {
            boxShadow: "0 10px 25px rgba(250, 204, 21, 0.40), 0 0 0 0 rgba(250, 204, 21, 0.50)",
          },
          "50%": {
            boxShadow: "0 14px 32px rgba(250, 204, 21, 0.50), 0 0 0 12px rgba(250, 204, 21, 0)",
          },
        },
      },
      animation: {
        "call-pulse": "call-pulse 2.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
