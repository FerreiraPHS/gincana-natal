const from64 = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export async function abrirEnvelope(nome, codigo, envelope) {
  if (typeof nome !== 'string' || !envelope || envelope.nome !== nome || !/^[A-Za-z0-9_-]{43}$/.test(codigo)) throw new Error('Dados inválidos');
  const bytes = from64(codigo);
  if (bytes.length !== 32 || btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== codigo) throw new Error('Código inválido');
  const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: from64(envelope.iv), additionalData: new TextEncoder().encode(nome), tagLength: 128 }, key, from64(envelope.dados));
  return new TextDecoder('utf-8', { fatal: true }).decode(plaintext);
}

if (typeof document !== 'undefined') {
  const form = document.querySelector('#sorteio-form');
  const status = document.querySelector('#sorteio-status');
  const select = document.querySelector('#sorteio-nome');
  const code = document.querySelector('#sorteio-codigo');
  const result = document.querySelector('#sorteio-resultado');
  try {
    const response = await fetch(form.dataset.envelopes, { cache: 'no-store' });
    if (!response.ok) throw new Error('Fechado');
    const data = await response.json();
    if (data.versao !== 1 || !Array.isArray(data.envelopes) || data.envelopes.length < 2) throw new Error('Fechado');
    for (const envelope of data.envelopes) {
      const option = document.createElement('option'); option.value = envelope.nome; option.textContent = envelope.nome; select.append(option);
    }
    status.hidden = true; form.hidden = false;
    form.addEventListener('submit', async event => {
      event.preventDefault(); result.textContent = '';
      try {
        const nome = select.value;
        const sorteado = await abrirEnvelope(nome, code.value.trim(), data.envelopes.find(e => e.nome === nome));
        result.textContent = `Você tirou: ${sorteado}`;
      } catch { result.textContent = 'Nome ou código inválido. Confira e tente novamente.'; }
      code.value = '';
    });
  } catch { status.hidden = false; }
}
