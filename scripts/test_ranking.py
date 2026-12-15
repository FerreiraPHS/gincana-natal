import unittest
from ranking import calcular
import importlib.util
from pathlib import Path
spec = importlib.util.spec_from_file_location('sync_public', Path(__file__).with_name('sync-public.py'))
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)
project = sync.project

class RankingTest(unittest.TestCase):
    def test_identificador_nao_numerico_joao_neto(self):
        state = {'participantes': {'joao-neto': 'João (neto)', '123': 'João'}, 'dias': {'2026-12-15': {'resultado_enviada_id': 'id', 'pontos': [{'numero':'joao-neto','pontos':10,'hora':'2026-12-15 12:12'}, {'numero':'123','pontos':5,'hora':'2026-12-15 12:13'}]}}}
        public = project({'participantes':['João','João (neto)'],'dias':{}}, state, {'dia':'2026-12-15','tipo':'resultado','id':'id'})
        self.assertEqual(public['dias']['15']['pontos'], {'João (neto)':10, 'João':5})
        self.assertEqual([(r['nome'],r['posicao']) for r in public['ranking']], [('João (neto)',1),('João',2)])
        self.assertNotIn('joao-neto', str(public))

    def test_cronologia_e_empates(self):
        names = {'1': 'Ana', '2': 'Bia', '3': 'Caio', '4': 'Duda'}
        def p(n, hora, **kw): return dict(numero=n, pontos=10, hora=hora, **kw)
        dias = {'2026-12-15': {'pontos': [p('1','2026-12-15 10:00',hora_segundos='2026-12-15 10:00:05'), p('2','2026-12-15 10:00',hora_segundos='2026-12-15 10:00:07'), p('3','2026-12-15 10:00'), p('4','2026-12-15 10:01')]}}
        ranks = {r['nome']: r['posicao'] for r in calcular(names, dias)}
        self.assertEqual(ranks, {'Ana': 1, 'Bia': 1, 'Caio': 1, 'Duda': 4})
        dias['2026-12-15']['pontos'][2]['hora_segundos'] = '2026-12-15 10:00:05'
        self.assertEqual({r['nome']: r['posicao'] for r in calcular(names, dias)}, {'Ana': 1, 'Caio': 1, 'Bia': 3, 'Duda': 4})
        dias['2026-12-15']['pontos'][3]['hora'] = None
        self.assertEqual(set(r['posicao'] for r in calcular(names, dias)), {1})

    def test_publicacao_nao_vaza_horarios(self):
        state = {'participantes': {'1': 'Ana', '2': 'Bia'}, 'dias': {'2026-12-15': {'resultado_enviada_id': 'id', 'pontos': [{'numero':'1','pontos':10,'hora':'2026-12-15 12:12'}, {'numero':'2','pontos':10,'hora':'2026-12-15 12:13'}]}}}
        public = project({'participantes':['Ana','Bia'],'dias':{}}, state, {'dia':'2026-12-15','tipo':'resultado','id':'id'})
        self.assertEqual([x['posicao'] for x in public['ranking']], [1,2])
        self.assertNotIn('12:12', str(public))
        self.assertNotIn('numero', str(public))

if __name__ == '__main__': unittest.main()
