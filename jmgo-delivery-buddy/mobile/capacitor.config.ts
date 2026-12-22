import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.intelekia.miaumiau.repartidores",
  appName: "Miau Miau Repartidores",
  webDir: "www",
  android: {
    // Android 15 draws edge-to-edge. "auto" insets the WebView below the status bar.
    adjustMarginsForEdgeToEdge: "auto",
    // Sin esto el GPS nativo deja de llegar al JS a los 5 min con la pantalla bloqueada.
    useLegacyBridge: true,
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: "DARK",
      backgroundColor: "#FF6300",
    },
    // Push nativo Android: copiar google-services.json a android/app/
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
  },
  server: {
    androidScheme: "http",
    cleartext: true,
  },
};

export default config;
