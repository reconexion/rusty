import { lazy, Suspense } from 'react';
import { useIde } from '../context';
import { Btn, iconFor, fileName } from './Icon';
import { ModelViewer } from './ModelViewer';
import { ImageViewer } from '../views/ImageViewer';
import { GitView } from '../views/GitView';
import { IslandEditor, GameView } from '../views/Island';
import { SnippetsView } from '../views/SnippetsView';
import { SettingsView } from '../views/SettingsView';
import { TodoView, CapsuleView } from '../views/Extras';
import { SceneView } from '../views/SceneView';

// El editor pesa: se carga aparte, mientras se ve la pantalla de carga
const editorCode = import('./Editor');
const Editor = lazy(() => editorCode.then((m) => ({ default: m.Editor })));

export const VIEWS = { Git: GitView, Isla: IslandEditor, Juego: GameView, Snippets: SnippetsView, Ajustes: SettingsView, Pendientes: TodoView, Historial: CapsuleView, Escena: SceneView };

function Content() {
  const { cur } = useIde();
  if (!cur) return <div className="stage" style={{ color: 'var(--mut)' }}>Abre un archivo del proyecto</div>;
  const View = VIEWS[cur];
  if (View) return <View />;
  if (/\.(glb|gltf)$/i.test(cur)) return <ModelViewer key={cur} path={cur} anim="quieto" big />;
  if (/\.(png|jpe?g|webp|gif|bmp|ico)$/i.test(cur)) return <ImageViewer key={cur} />;
  return <Suspense fallback={null}><Editor key={cur} /></Suspense>;
}

export function Center() {
  const { open, cur, openFile, closeTab, files, saved } = useIde();
  return (
    <main id="center" style={{ position: 'relative' }}>
      <div id="tabs">
        {open.map((p) => (
          <div key={p} className={`tab${p === cur ? ' on' : ''}${p in files && files[p] !== saved[p] ? ' dirty' : ''}`}>
            <Btn icon={iconFor(p)} onClick={() => openFile(p)}>{fileName(p)}</Btn>
            <Btn icon="x" aria-label={`Cerrar ${fileName(p)}`} onClick={() => closeTab(p)} />
          </div>
        ))}
      </div>
      <div id="view"><Content /></div>
    </main>
  );
}
