export type RendererBackend = 'webgl2' | 'webgpu';

export interface RendererCapabilities {
  webgl2: boolean;
  webgpu: boolean;
  adapterName?: string;
}

interface GpuLike {
  requestAdapter?: (options?: {
    powerPreference?: 'low-power' | 'high-performance';
  }) => Promise<{
    info?: { description?: string; vendor?: string; architecture?: string };
  } | null>;
}

let cachedCapabilities: RendererCapabilities | null = null;

export async function detectRendererCapabilities(
  forceRefresh = false,
): Promise<RendererCapabilities> {
  if (cachedCapabilities && !forceRefresh) {
    return cachedCapabilities;
  }

  let webgl2 = false;
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      webgl2 = gl !== null;
    } catch {
      webgl2 = false;
    }
  }

  let webgpu = false;
  let adapterName: string | undefined;
  const webgpuEnabled =
    import.meta.env?.VITE_ENABLE_WEBGPU_EXPERIMENTAL !== 'false';
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as unknown as { gpu?: GpuLike })
      : undefined;

  if (webgpuEnabled && nav?.gpu?.requestAdapter) {
    try {
      const adapter = await nav.gpu.requestAdapter({
        powerPreference: 'high-performance',
      });
      if (adapter) {
        webgpu = true;
        adapterName =
          adapter.info?.description ||
          adapter.info?.vendor ||
          adapter.info?.architecture ||
          'WebGPU Adapter';
      }
    } catch {
      webgpu = false;
    }
  }

  cachedCapabilities = {
    webgl2,
    webgpu,
    adapterName,
  };
  return cachedCapabilities;
}

export function getCachedRendererCapabilities(): RendererCapabilities | null {
  return cachedCapabilities;
}
