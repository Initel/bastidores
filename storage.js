'use strict';

const gate = $('#gate');
const gateMessage = $('#gate-message');
const shell = $('#shell');
const loginButton = $('#login');
const logoutButton = $('#logout');
const demoKey = 'bastidores-demo-v1';

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function changedError() {
  return Object.assign(new Error('Registro alterado'), { code: 'record-changed' });
}

function checkRevision(current, expected) {
  if ((current?.revision ?? null) !== expected) throw changedError();
}

function showWorkspace(label, detail, canSignOut) {
  $('#account-label').textContent = label;
  $('#account-detail').textContent = detail;
  logoutButton.hidden = !canSignOut;
  gate.hidden = true;
  shell.hidden = false;
  render();
}

function showGate(message, canLogin) {
  shell.hidden = true;
  if (dialog.open) dialog.close();
  if (backupDialog.open) backupDialog.close();
  gate.hidden = false;
  gateMessage.textContent = message;
  loginButton.hidden = !canLogin;
}

function demoRecords() {
  const date = offset => {
    const day = new Date();
    day.setDate(day.getDate() + offset);
    return iso(day);
  };
  return [
    {
      id: 'demo-1', kind: 'cosplay', name: 'Guardião Astral', work: 'Projeto autoral',
      types: 'Armadura, props', status: 'active', due: date(28), wearer: 'Eu mesmo',
      notes: 'Armadura em EVA com acabamento metálico.', tools: 'Estilete, soprador térmico', budget: 120000,
      costs: [{ name: 'EVA e cola', planned: 30000, actual: 28500 }, { name: 'Tintas', planned: 20000, actual: 14250 }],
      tasks: [
        { name: 'Cortar moldes', status: 'done', due: '' },
        { name: 'Montar ombreiras', status: 'active', due: date(12) },
        { name: 'Pintar a armadura', status: 'planned', due: '' }
      ], updatedAt: 3, revision: 'demo-1'
    },
    {
      id: 'demo-2', kind: 'cosplay', name: 'Oráculo do Deserto', work: 'Projeto autoral',
      types: 'Roupa, acessórios', status: 'planned', budget: 85000,
      costs: [{ name: 'Tecidos', planned: 32000, actual: null }], tasks: [], updatedAt: 2, revision: 'demo-2'
    },
    {
      id: 'demo-3', kind: 'event', name: 'Festival Geek', city: 'São Paulo', start: date(2), end: date(4),
      credential: 'confirmed', hotel: 39000, transport: 13000, ticket: null, limit: 150000, onSite: null,
      updatedAt: 1, revision: 'demo-3'
    },
    {
      id: 'demo-4', kind: 'event', name: 'Encontro de Colecionadores', city: 'Campinas', start: date(13), end: date(13),
      credential: 'pending', hotel: null, transport: 7500, ticket: 4500, limit: 100000, onSite: null,
      updatedAt: 1, revision: 'demo-4'
    }
  ];
}

function startDemo() {
  const read = () => {
    const stored = localStorage.getItem(demoKey);
    return stored === null ? demoRecords() : JSON.parse(stored);
  };
  const change = (record, expected, remove) => {
    const items = read();
    checkRevision(items.find(item => item.id === record.id), expected);
    const updated = items.filter(item => item.id !== record.id);
    const saved = remove ? null : { ...record, revision: newId() };
    if (saved) updated.push(saved);
    localStorage.setItem(demoKey, JSON.stringify(updated));
    return saved;
  };
  try {
    records = read();
    localStorage.setItem(demoKey, JSON.stringify(records));
  } catch {
    showGate('O navegador bloqueou o armazenamento local. Abra a pasta em um servidor local para experimentar.', false);
    return;
  }
  backend = {
    exportRecords: read,
    importRecords(items) {
      const current = read();
      const ids = new Set(current.map(record => record.id));
      const additions = items.filter(item => !ids.has(item.id));
      const updated = [...current, ...additions.map(item => ({ ...item, revision: newId() }))];
      localStorage.setItem(demoKey, JSON.stringify(updated));
      records = updated;
      render();
      return { added: additions.length, existing: items.length - additions.length };
    },
    save: (record, expected) => change(record, expected, false),
    remove: (record, expected) => change(record, expected, true)
  };
  window.addEventListener('storage', event => {
    if (event.key !== demoKey) return;
    records = read();
    render();
  });
  showWorkspace('Demonstração local', 'Dados deste navegador', false);
}

async function startCloud(settings) {
  const cdn = 'https://www.gstatic.com/firebasejs/13.5.0/';
  const [apps, authApi, dbApi] = await Promise.all([
    import(cdn + 'firebase-app.js'), import(cdn + 'firebase-auth.js'), import(cdn + 'firebase-firestore.js')
  ]);
  const app = apps.initializeApp(settings.firebase);
  const auth = authApi.getAuth(app);
  await authApi.setPersistence(auth, authApi.browserSessionPersistence);
  const db = dbApi.getFirestore(app);
  let unsubscribe;
  let gateHint;

  loginButton.addEventListener('click', async () => {
    loginButton.disabled = true;
    try {
      const provider = new authApi.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await authApi.signInWithPopup(auth, provider);
    } catch (error) {
      const messages = {
        'auth/unauthorized-domain': 'Autorize o domínio deste site em Authentication no Firebase.',
        'auth/popup-blocked': 'Permita a janela de login no navegador e tente novamente.',
        'auth/popup-closed-by-user': 'A janela de login foi fechada. Você pode tentar novamente.'
      };
      showGate(messages[error.code] ?? 'Falha ao entrar. Confira a conexão e a configuração do Firebase.', true);
    } finally {
      loginButton.disabled = false;
    }
  });

  logoutButton.addEventListener('click', async () => {
    try {
      await authApi.signOut(auth);
    } catch {
      notice = 'Não foi possível sair. Tente novamente.';
      render();
    }
  });

  authApi.onAuthStateChanged(auth, async user => {
    unsubscribe?.();
    backend = undefined;
    records = [];
    notice = '';
    main.replaceChildren();
    if (!user) {
      showGate(gateHint ?? 'Entre com sua conta Google para acessar seu planejamento.', true);
      gateHint = undefined;
      return;
    }
    if (!settings.ownerUid || user.uid !== settings.ownerUid) {
      if (!settings.ownerUid) {
        gateHint = 'Para concluir a configuração, copie o UID desta conta: ' + user.uid;
      } else {
        gateHint = 'Esta conta Google não tem acesso ao painel.';
        if (isLocal) gateHint += '\nUID da conta usada: ' + user.uid;
      }
      showGate(gateHint, false);
      await authApi.signOut(auth);
      return;
    }
    showGate('Carregando seus registros…', false);
    const collection = dbApi.collection(db, 'owners', user.uid, 'records');
    const change = (record, expected, remove) => {
      const ref = dbApi.doc(collection, record.id);
      const saved = remove ? null : { ...record, revision: newId() };
      return dbApi.runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        checkRevision(snapshot.exists() ? snapshot.data() : null, expected);
        if (saved) transaction.set(ref, saved);
        else transaction.delete(ref);
        return saved;
      });
    };
    backend = {
      async exportRecords() {
        const snapshot = await dbApi.getDocsFromServer(collection);
        return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      },
      async importRecords(items) {
        let added = 0;
        // Keep each transaction well within Firestore's request-size limit.
        for (let start = 0; start < items.length; start += 8) {
          const group = items.slice(start, start + 8);
          added += await dbApi.runTransaction(db, async transaction => {
            const refs = group.map(item => dbApi.doc(collection, item.id));
            const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
            let count = 0;
            snapshots.forEach((snapshot, index) => {
              if (snapshot.exists()) return;
              transaction.set(refs[index], { ...group[index], revision: newId() });
              count++;
            });
            return count;
          });
        }
        return { added, existing: items.length - added };
      },
      save: (record, expected) => change(record, expected, false),
      remove: (record, expected) => change(record, expected, true)
    };
    unsubscribe = dbApi.onSnapshot(collection, snapshot => {
      records = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      notice = '';
      showWorkspace(user.displayName ?? 'Área pessoal', 'Sincronização ativa', true);
    }, () => {
      backend = undefined;
      records = [];
      showGate('Não foi possível acessar os registros. Confira as regras do Firestore e recarregue a página.', false);
    });
  });
}

const settings = window.BASTIDORES_CONFIG;
const isConfigured = ['apiKey', 'authDomain', 'projectId', 'appId'].every(key => settings?.firebase?.[key]);
const isLocal = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
if (isConfigured && location.protocol !== 'file:') {
  startCloud(settings).catch(() => showGate('Falha ao conectar ao Firebase. Verifique a conexão e a configuração e recarregue a página.', false));
} else if (isLocal) {
  startDemo();
} else {
  showGate('O acesso privado será liberado após a configuração da conta do proprietário.', false);
}
