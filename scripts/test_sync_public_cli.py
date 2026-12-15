import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


class SyncPublicCliTest(unittest.TestCase):
    def test_utf8_stdin_with_cp1252_stdio(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            site, bot, remote = root / 'site', root / 'bot', root / 'remote.git'
            (site / 'scripts').mkdir(parents=True)
            (site / 'src/data').mkdir(parents=True)
            (bot / 'gincana').mkdir(parents=True)
            for name in ('sync-public.py', 'ranking.py'):
                shutil.copy2(Path(__file__).with_name(name), site / 'scripts' / name)
            data = site / 'src/data/public.json'
            data.write_text(json.dumps({'participantes': [], 'dias': {}}), encoding='utf-8')
            (bot / 'gincana/estado.json').write_text(json.dumps({
                'dias': {'2026-12-15': {'tarefa_enviada_id': 'id'}}
            }), encoding='utf-8')
            def git(*args, cwd=site):
                subprocess.run(['git', *args], cwd=cwd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            git('init', '--bare', str(remote), cwd=root)
            git('init', '-b', 'main')
            git('config', 'user.name', 'Teste')
            git('config', 'user.email', 'teste@example.invalid')
            git('remote', 'add', 'origin', str(remote))
            git('add', 'src/data/public.json')
            git('commit', '-m', 'Inicial')
            event = {'dia': '2026-12-15', 'tipo': 'tarefa', 'id': 'id',
                     'texto': 'Desafio de demonstração\nEscreva um cartão de Natal.'}
            env = dict(os.environ, GINCANA_BOT_ROOT=str(bot), PYTHONIOENCODING='cp1252')
            subprocess.run([sys.executable, str(site / 'scripts/sync-public.py')],
                           input=json.dumps(event, ensure_ascii=False).encode('utf-8'),
                           env=env, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            published = json.loads(data.read_text(encoding='utf-8'))['dias']['15']
            self.assertEqual(published['titulo'], 'Desafio de demonstração')
            self.assertEqual(published['texto'], event['texto'])


if __name__ == '__main__':
    unittest.main()
