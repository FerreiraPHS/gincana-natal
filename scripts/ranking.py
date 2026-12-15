"""Ranking privado compartilhado; somente nomes, pontos e posicoes podem ser publicados."""
from datetime import datetime, timedelta


def calcular(participantes, dias, ate_dia=None):
    tabela = {numero: {'nome': nome, 'pontos': 0, 'primeira': None, 'desconhecida': False} for numero, nome in participantes.items()}
    for dia, info in sorted(dias.items()):
        if ate_dia and dia > ate_dia:
            continue
        for item in info.get('pontos', []):
            numero = item.get('numero')
            pontos = item.get('pontos')
            if numero not in tabela or isinstance(pontos, bool) or not isinstance(pontos, int):
                continue
            linha = tabela[numero]
            linha['pontos'] += pontos
            if pontos <= 0:
                continue
            texto = item.get('hora_segundos') or item.get('hora')
            try:
                inicio = datetime.strptime(texto, '%Y-%m-%d %H:%M:%S' if len(texto) == 19 else '%Y-%m-%d %H:%M')
                fim = inicio if len(texto) == 19 else inicio + timedelta(seconds=59)
                if linha['primeira'] is None or inicio < linha['primeira'][0]:
                    linha['primeira'] = (inicio, fim)
            except (TypeError, ValueError):
                linha['desconhecida'] = True
    resultado = []
    for pontos in sorted({x['pontos'] for x in tabela.values()}, reverse=True):
        grupo = [x for x in tabela.values() if x['pontos'] == pontos]
        # Unknown chronology prevents asserting any priority within this score group.
        if pontos <= 0 or any(x['primeira'] is None or x['desconhecida'] for x in grupo):
            grupos = [grupo]
        else:
            grupo.sort(key=lambda x: x['primeira'][0])
            grupos = []
            for x in grupo:
                if not grupos or x['primeira'][0] > max(y['primeira'][1] for y in grupos[-1]):
                    grupos.append([x])
                else:
                    grupos[-1].append(x)
        for empate in grupos:
            posicao = len(resultado) + 1
            for x in sorted(empate, key=lambda x: x['nome'].casefold()):
                resultado.append({'nome': x['nome'], 'pontos': x['pontos'], 'posicao': posicao})
    return resultado
