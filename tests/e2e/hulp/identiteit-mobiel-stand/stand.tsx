import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IdentiteitAccountPagina, type IdentiteitSectie } from '../../../../src/identiteit/IdentiteitAccountPagina';

const ids = ['personalization', 'menu', 'themes', 'languages', 'widgets', 'melding', 'sharing', 'identity', 'account', 'sessions', 'methods', 'security', 'recovery'];

function Proef() {
  const [actief, setActief] = useState('menu');
  const secties: IdentiteitSectie[] = ids.map((id) => ({
    id,
    titel: id,
    inhoud: id === actief ? <div className='settings-center ia-inline' data-proef={id}>
      {id === 'menu' ? <div className='settings-menu-editor'>
        <article><span>☰</span><div><strong>Огляд</strong><small>Видимий пункт</small></div><button type='button'>◉</button><button type='button'>✎</button><button type='button'>⚙</button><select aria-label='Піктограма'><option>Меню</option></select></article>
      </div> : id === 'languages' ? <div className='settings-choice-grid language'>
        <button type='button'><strong>🇺🇦 Українська</strong></button><button type='button'><strong>🇧🇪 Nederlands</strong></button>
      </div> : <div className='settings-card-grid'>
        <button type='button' className='settings-card'><span>◈</span><span><strong>Керування налаштуваннями</strong><small>Наявна дія та її докладне пояснення.</small></span></button>
      </div>}
    </div> : null,
  }));
  return <IdentiteitAccountPagina lang='uk' actief={actief} secties={secties} onKies={setActief} gebruiker={{ naam: 'Олена Коваль', email: 'olena@example.test', foto: '' }} />;
}

createRoot(document.getElementById('root')!).render(<Proef />);
