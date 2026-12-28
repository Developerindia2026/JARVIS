interface JarvisDesktopAPI {
  ping: () => Promise<{
    success: boolean;
    message: string;
    platform: string;
    version: string;
  }>;
}

interface Window {
  jarvisDesktop?: JarvisDesktopAPI;
}
