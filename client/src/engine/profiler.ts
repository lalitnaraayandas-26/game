import type { RendererBackend } from './capabilities';

export interface ApexMetrics {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  loadedChunks: number;
  geometries: number;
  textures: number;
  rendererBackend: RendererBackend;
  updatedAt: number;
}

declare global {
  interface Window {
    __APEX_METRICS__?: ApexMetrics;
  }
}

const metricsState: ApexMetrics = {
  fps: 60,
  frameMs: 16.67,
  drawCalls: 0,
  triangles: 0,
  loadedChunks: 0,
  geometries: 0,
  textures: 0,
  rendererBackend: 'webgl2',
  updatedAt: 0,
};

function syncWindowMetrics(): void {
  if (typeof window !== 'undefined') {
    window.__APEX_METRICS__ = metricsState;
  }
}

syncWindowMetrics();

export interface FrameRenderInfo {
  calls?: number;
  triangles?: number;
  geometries?: number;
  textures?: number;
}

export function recordFrameMetrics(
  deltaSec: number,
  renderInfo?: FrameRenderInfo,
): void {
  const clampedDt = Math.min(0.25, Math.max(0.0005, deltaSec));
  const instMs = clampedDt * 1000;
  const alpha = 0.12;
  metricsState.frameMs =
    metricsState.updatedAt === 0
      ? instMs
      : metricsState.frameMs * (1 - alpha) + instMs * alpha;
  metricsState.fps =
    metricsState.frameMs > 0 ? Math.round((1000 / metricsState.frameMs) * 10) / 10 : 60;

  if (renderInfo) {
    if (typeof renderInfo.calls === 'number') {
      metricsState.drawCalls = renderInfo.calls;
    }
    if (typeof renderInfo.triangles === 'number') {
      metricsState.triangles = renderInfo.triangles;
    }
    if (typeof renderInfo.geometries === 'number') {
      metricsState.geometries = renderInfo.geometries;
    }
    if (typeof renderInfo.textures === 'number') {
      metricsState.textures = renderInfo.textures;
    }
  }

  metricsState.updatedAt =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  syncWindowMetrics();
}

export function setLoadedChunksMetric(count: number): void {
  metricsState.loadedChunks = Math.max(0, Math.floor(count));
  syncWindowMetrics();
}

export function setRendererBackendMetric(backend: RendererBackend): void {
  metricsState.rendererBackend = backend;
  syncWindowMetrics();
}

export function getApexMetrics(): ApexMetrics {
  return { ...metricsState };
}
