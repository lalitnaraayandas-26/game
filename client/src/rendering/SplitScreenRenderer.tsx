import React, { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { cameraRegistry } from '../camera/cameraRegistry';
import { useSettingsStore } from '../state/settingsStore';

interface ViewportRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const SplitScreenRenderer: React.FC = () => {
  const { gl, size } = useThree();

  useEffect(() => {
    return () => {
      gl.setScissorTest(false);
      gl.autoClear = true;
      gl.setViewport(0, 0, size.width, size.height);
      gl.setScissor(0, 0, size.width, size.height);
    };
  }, [gl, size.width, size.height]);

  useFrame(({ gl: renderer, scene, camera, size: viewSize }) => {
    const orientation = useSettingsStore.getState().splitOrientation;
    const width = Math.max(2, Math.floor(viewSize.width));
    const height = Math.max(2, Math.floor(viewSize.height));

    let vp1: ViewportRect;
    let vp2: ViewportRect;

    if (orientation === 'horizontal') {
      // WebGL viewport origin (0,0) is bottom-left: P1 top, P2 bottom
      const halfH = Math.floor(height / 2);
      vp1 = { x: 0, y: halfH, w: width, h: height - halfH };
      vp2 = { x: 0, y: 0, w: width, h: halfH };
    } else {
      // Vertical split: P1 left, P2 right
      const halfW = Math.floor(width / 2);
      vp1 = { x: 0, y: 0, w: halfW, h: height };
      vp2 = { x: halfW, y: 0, w: width - halfW, h: height };
    }

    const cam1 = cameraRegistry.camera1 ?? camera;
    const cam2 = cameraRegistry.camera2 ?? camera;

    const prevAutoClear = renderer.autoClear;
    renderer.setScissorTest(true);
    renderer.autoClear = false;

    const renderHalf = (vp: ViewportRect, cam: typeof cam1) => {
      if ('aspect' in cam && typeof cam.aspect === 'number') {
        cam.aspect = vp.w / Math.max(1, vp.h);
        cam.updateProjectionMatrix();
      }
      renderer.setViewport(vp.x, vp.y, vp.w, vp.h);
      renderer.setScissor(vp.x, vp.y, vp.w, vp.h);
      renderer.clear(true, true, true);
      renderer.render(scene, cam);
    };

    renderHalf(vp1, cam1);
    renderHalf(vp2, cam2);

    renderer.setScissorTest(false);
    renderer.autoClear = prevAutoClear;
    renderer.setViewport(0, 0, width, height);
    renderer.setScissor(0, 0, width, height);
  }, 1);

  return null;
};
