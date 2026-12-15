"""Project confirmed bot events into public data. Never copy the private state."""
import json, os, re, shutil, subprocess, sys
from pathlib import Path
from ranking import calcular

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'src/data/public.json'
BOT = Path(os.environ.get('GINCANA_BOT_ROOT', r'C:/Users/ferre/.orca/bots/gincana-de-natal'))

def project(public, state, event):
    day = event['dia']
    if not re.fullmatch(r'2026-12-(1[5-9]|2[0-4])', day):
        raise ValueError('data inválida')
    info = state.get('dias', {}).get(day, {})
    kind = event['tipo']
    if kind in ('tarefa', 'resultado'):
        confirmed = info.get(kind + '_enviada_id') == event.get('id')
    elif kind == 'aviso':
        confirmed = bool(info.get('tarefa_enviada_id')) and bool(info.get('avisos')) and info['avisos'][-1].get('id') == event.get('id')
    else:
        confirmed = False
    if not confirmed or not event.get('id'):
        raise ValueError('envio não confirmado')
    number = str(int(day[-2:]))
    output = public.setdefault('dias', {}).setdefault(number, {})
    if kind in ('tarefa', 'aviso'):
        text = event.get('texto', '').strip()
        if not text or re.search(r'gabarito|n[aã]o enviar|@g\.us|@s\.whatsapp\.net|(?<!\d)\d{10,}(?!\d)', text, re.I):
            raise ValueError('texto vazio ou com conteúdo privado')
        if kind == 'tarefa':
            output['titulo'] = text.splitlines()[0][:120]
            output['texto'] = text
        elif output.get('titulo') and text not in output.get('texto', ''):
            output['texto'] = output.get('texto', '') + '\n\n' + text
        elif not output.get('titulo'):
            raise ValueError('tarefa ainda não publicada')
    if kind == 'resultado':
        names = state.get('participantes', {})
        allowed = set(public['participantes'])
        scores = {}
        for item in info.get('pontos', []):
            name = names.get(item.get('numero'))
            value = item.get('pontos')
            if name in allowed and isinstance(value, int) and not isinstance(value, bool):
                scores[name] = scores.get(name, 0) + value
        output['pontos'] = scores
        publicados = {d: dados for d, dados in state.get('dias', {}).items() if d <= day and dados.get('resultado_enviada_id')}
        participantes = {numero: nome for numero, nome in names.items() if nome in allowed}
        public['ranking'] = calcular(participantes, publicados, day)
    return public

def main():
    event = json.loads(sys.stdin.buffer.read().decode('utf-8'))
    state = json.loads((BOT/'gincana/estado.json').read_text(encoding='utf-8'))
    public = json.loads(DATA.read_text(encoding='utf-8'))
    public = project(public, state, event)
    files = ['src/data/public.json']
    panel = BOT/'gincana/midia/dia21/painel.png'
    image = event.get('imagem')
    if event['tipo'] in ('tarefa', 'aviso') and event['dia'] == '2026-12-21' and image and Path(image).resolve() == panel.resolve() and panel.is_file():
        target = ROOT/'public/tarefas/dia21.png'
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(panel, target)
        public['dias']['21']['imagem'] = 'tarefas/dia21.png'
        files.append('public/tarefas/dia21.png')
    DATA.write_text(json.dumps(public, ensure_ascii=False, indent=2)+'\n',encoding='utf-8')
    subprocess.run(['git','add','--',*files],cwd=ROOT,check=True,timeout=10)
    diff = subprocess.run(['git','diff','--cached','--quiet','--',*files],cwd=ROOT,timeout=10)
    if diff.returncode == 1:
        subprocess.run(['git','commit','--only','-m','Atualiza gincana após envio confirmado','--',*files],cwd=ROOT,check=True,timeout=15)
    elif diff.returncode != 0: raise RuntimeError('falha ao verificar alterações')
    subprocess.run(['git','push','origin','main'],cwd=ROOT,check=True,timeout=20)

if __name__ == '__main__': main()
