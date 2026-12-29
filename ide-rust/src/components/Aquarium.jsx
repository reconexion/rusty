import { useEffect, useRef } from 'react';
import { useIde } from '../context';
import { createAquarium } from '../lib/aquarium';
import { animationsOff } from '../useAppearance';

export function Aquarium() {
  const { fishImages } = useIde();
  const canvas = useRef(null), tank = useRef(null);
  useEffect(() => {
    tank.current = createAquarium(canvas.current, animationsOff);
    return () => tank.current.stop();
  }, []);
  useEffect(() => tank.current.setImages(fishImages), [fishImages]);
  return <canvas id="tank" ref={canvas} aria-hidden="true" />;
}
