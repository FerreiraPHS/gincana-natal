"""Importa somente arquivos finais nomeados exatamente pelo slug da pessoa."""
import json, shutil, unicodedata
from pathlib import Path
root=Path(__file__).resolve().parents[1]
source=Path(r'C:/Users/ferre/orca/projects/gincana-natal-fotos/caricaturas')
data_path=root/'src/data/public.json'
data=json.loads(data_path.read_text(encoding='utf-8'))
out=root/'public/caricaturas'
out.mkdir(parents=True,exist_ok=True)
images={}
for name in data['participantes']:
    slug='-'.join(''.join(c for c in unicodedata.normalize('NFD',name.lower()) if unicodedata.category(c)!='Mn').split())
    candidates=[source/(slug+ext) for ext in ('.png','.webp','.jpg','.jpeg') if (source/(slug+ext)).is_file()]
    if len(candidates)>1: raise SystemExit(f'Arquivo amb?guo: {name}')
    if candidates:
        target=out/candidates[0].name
        shutil.copyfile(candidates[0],target)
        images[name]='caricaturas/'+target.name
for existing in out.iterdir():
    if existing.is_file() and existing.name not in {Path(x).name for x in images.values()}:
        existing.unlink()
data['imagens']=images
data_path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'{len(images)} caricaturas importadas')
