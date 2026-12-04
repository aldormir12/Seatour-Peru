"""Reconciliar portadas locales sin copiar imagenes, tocar MP3 ni usar la red."""
import argparse
import csv
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import unicodedata

from importar import limpiar_nombre, metadatos_nombre, leer_online, portada_asociada, sha, metadatos_confirmados

EXTENSIONES = {'.jpg', '.jpeg', '.png', '.avif', '.webp'}


def normalizar(value):
    value = ''.join(c for c in unicodedata.normalize('NFKD', value.casefold()) if not unicodedata.combining(c))
    return ' '.join(re.findall(r'[^\W_]+', value))


def titulo_base(value):
    value = limpiar_nombre(value)
    return re.sub(r'\s*[\(\[].*?(?:feat\.?|remix|remaster).*?[\)\]]\s*$', '', value, flags=re.I).strip()


def generar(root):
    media = root.resolve() / 'local-media/music'
    inbox, covers = media / 'inbox', media / 'covers'
    processed = media / 'processed'
    processed.mkdir(parents=True, exist_ok=True)
    revision_path = media / 'revision-portadas.json'
    revision = json.loads(revision_path.read_text(encoding='utf-8')) if revision_path.exists() else {}
    imagenes = {p.relative_to(covers).as_posix(): p for p in covers.rglob('*')
                if p.is_file() and not p.is_symlink() and p.suffix.lower() in EXTENSIONES}
    catalogo = []
    historico = {}
    informes_leidos = []
    for informe in sorted(processed.glob('*.json')):
        try:
            data = json.loads(informe.read_text(encoding='utf-8'))
            for entrada in data.get('resultados', []):
                if entrada.get('sha256') and entrada.get('metadatos'):
                    historico.setdefault(entrada['sha256'], []).append(entrada['metadatos'])
            informes_leidos.append(informe.name)
        except (ValueError, AttributeError):
            continue
    for path in sorted(inbox.rglob('*')):
        if not path.is_file() or path.suffix.lower() != '.mp3' or path.is_symlink():
            continue
        digest = sha(path)
        datos = historico.get(digest, [])
        artista, titulo = metadatos_nombre(path.stem)
        titulos = {limpiar_nombre(path.stem), titulo or limpiar_nombre(path.stem)}
        titulos.update(d['titulo'] for d in datos if d.get('titulo'))
        catalogo.append(dict(archivo=path.relative_to(inbox).as_posix(), sha256=digest,
                             artista=artista, titulos=titulos))
    artistas = {normalizar(c['artista']) for c in catalogo if c['artista']}
    for cancion in catalogo:
        partes = re.split(r'\s+[-–—]\s*|\s*[-–—]\s+', limpiar_nombre(Path(cancion['archivo']).stem))
        if len(partes) == 2 and normalizar(partes[1]) in artistas:
            cancion['titulos'].add(partes[0])
    csv_path = media / 'asociaciones-portadas.csv'
    filas = []
    if csv_path.exists():
        with csv_path.open(encoding='utf-8-sig', newline='') as source:
            reader = csv.DictReader(source)
            if reader.fieldnames != ['archivo_mp3', 'portada']:
                raise ValueError('Columnas inesperadas en CSV existente; se conserva sin cambios')
            filas = list(reader)
    bloqueadas = revision.get('imagenesEnDuda', {})
    confirmadas = revision.get('asociacionesConfirmadas', {})
    asociadas, pendientes, ambiguas = [], [], []
    usadas = set()
    grupos = {}
    for cancion in catalogo:
        archivo = cancion['archivo']
        existentes = {r['portada'] for r in filas if r['archivo_mp3'] == archivo and r['portada']}
        nombres = {normalizar(titulo_base(t)) for t in cancion['titulos']}
        candidatos = [n for n in imagenes if normalizar(Path(n).stem) in nombres]
        dudosas = [n for n in candidatos if n in bloqueadas]
        candidatos = [n for n in candidatos if n not in bloqueadas]
        fuente = 'CSV existente' if existentes else 'Coincidencia local normalizada'
        seleccion = existentes
        if not seleccion and archivo in confirmadas:
            seleccion = {confirmadas[archivo]['portada']}
            fuente = confirmadas[archivo].get('motivo', 'Confirmada por revision')
        if not seleccion:
            online, portada = leer_online(covers, cancion['sha256'])
            if portada:
                seleccion, fuente = {portada.relative_to(covers).as_posix()}, online['fuente']
        if not seleccion and len(candidatos) == 1:
            seleccion = set(candidatos)
        online, portada_online = leer_online(covers, cancion['sha256'])
        if portada_online and seleccion == {portada_online.relative_to(covers).as_posix()}:
            fuente = online['fuente']
        elif archivo in confirmadas and seleccion == {confirmadas[archivo]['portada']}:
            fuente = confirmadas[archivo].get('motivo', fuente)
        if len(seleccion) == 1 and next(iter(seleccion)) in imagenes:
            nombre = next(iter(seleccion))
            fila = dict(archivo_mp3=archivo, portada=nombre)
            if fila not in filas:
                filas.append(fila)
            usadas.add(nombre)
            grupos.setdefault(nombre, []).append(archivo)
            asociadas.append(dict(archivo_mp3=archivo, sha256=cancion['sha256'], portada=nombre,
                                  portadaSha256=sha(imagenes[nombre]), fuente=fuente,
                                  metadatosManuales=metadatos_confirmados(inbox / archivo, covers, cancion['sha256'])))
        else:
            pendientes.append(dict(archivo_mp3=archivo, sha256=cancion['sha256']))
            if seleccion or candidatos or dudosas:
                ambiguas.append(dict(archivo_mp3=archivo, candidatos=sorted(seleccion or set(candidatos + dudosas)),
                                      motivos=[bloqueadas[n] for n in dudosas] or ['Sin una asociacion unica valida']))
    temporal = csv_path.with_suffix('.csv.tmp')
    with temporal.open('w', encoding='utf-8-sig', newline='') as output:
        writer = csv.DictWriter(output, fieldnames=['archivo_mp3', 'portada'])
        writer.writeheader()
        writer.writerows(filas)
    temporal.replace(csv_path)
    # Comprobar todas las asociaciones efectivas con el mismo lector del importador.
    for item in asociadas:
        assert portada_asociada(inbox / item['archivo_mp3'], covers) == covers / item['portada']
    informe = dict(fecha=datetime.now(timezone.utc).isoformat(), informesRevisados=informes_leidos,
        resumen=dict(archivosMp3=len(catalogo), cancionesUnicas=len({c['sha256'] for c in catalogo}),
                     imagenes=len(imagenes), archivosAsociados=len(asociadas),
                     cancionesAsociadas=len({a['sha256'] for a in asociadas}), sinPortada=len(pendientes),
                     imagenesSinUtilizar=len(set(imagenes) - usadas), asociacionesAmbiguas=len(ambiguas)),
        asociadas=asociadas, sinPortada=pendientes,
        imagenesSinUtilizar=[dict(archivo=n, motivo=bloqueadas.get(n, 'Sin coincidencia confirmada')) for n in sorted(set(imagenes) - usadas)],
        asociacionesAmbiguas=ambiguas,
        portadasCompartidas=[dict(portada=n, album=revision.get('albumes', {}).get(n), archivos=archivos)
                             for n, archivos in grupos.items() if len(archivos) > 1],
        duplicados=[dict(sha256=d, archivos=[c['archivo'] for c in catalogo if c['sha256'] == d])
                    for d in sorted({c['sha256'] for c in catalogo}) if sum(c['sha256'] == d for c in catalogo) > 1],
        observaciones=revision.get('observaciones', []), validacion=revision.get('validacion', {}))
    (processed / 'informe-asociaciones-portadas.json').write_text(json.dumps(informe, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(informe['resumen'], ensure_ascii=True))
    return informe


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    generar(parser.parse_args().root)
