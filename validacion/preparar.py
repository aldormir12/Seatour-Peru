"""Preparación local explícita. No llama a Docker ni a PostgreSQL."""
import base64
import hashlib
import json
from pathlib import Path, PurePosixPath
import secrets
import subprocess
import tarfile


def exigir(condicion, mensaje):
    if not condicion:
        raise SystemExit(mensaje)


def sha256(ruta):
    with ruta.open('rb') as archivo:
        return hashlib.file_digest(archivo, 'sha256').hexdigest()


def main():
    destino = Path(__file__).resolve().parent
    raiz = destino.parent
    rama = subprocess.check_output(['git', 'branch', '--show-current'], cwd=raiz, text=True).strip()
    exigir(rama == 'feature/salidas-multiples', 'Rama incorrecta; no se prepara nada.')
    exigir(not (destino / '.env').exists() and not (destino / '.local').exists(),
           'Ya existe preparación local. No se sobrescriben secretos ni archivos.')
    respaldo = raiz / 'backups/copia-candidata-20261117T032640Z-111550'
    verificaciones = {
        respaldo / 'original-nuevo.dump': 'f3073f0e7fb3a8e326a04d918a544478099171478d7278252afae3b02b1997ee',
        respaldo / 'original-uploads.tar.gz': 'c857f161616a0cd28b776c3e42b1cf58942a747fe0dadf0da6fe6fff2b37a742',
        respaldo / 'original-uploads-inventario.json': '44110c3caddff2d03bdeab4da57035d7a4b3a082fccb15a98899ae5a187b24dd',
        raiz / 'sql/20261116_actividades_maritimas_tours.sql': '6a59dc6e9dc7075699dc92f64af6ee580fb061b140a27018a7c909c38c7884c7',
        raiz / 'sql/20261117_zona_maritima_el_nuro.sql': '52bb7e3e4bb2073e47d8971fd47567b6f17be702e944d2f60220885566060b6c',
    }
    for ruta, esperado in verificaciones.items():
        exigir(ruta.is_file() and sha256(ruta) == esperado, 'No coincide el respaldo o SQL esperado: ' + str(ruta))
    inventario = json.loads((respaldo / 'original-uploads-inventario.json').read_text(encoding='utf-8-sig'))
    exigir(len(inventario) == 54, 'El inventario no contiene los 54 archivos esperados.')
    with tarfile.open(respaldo / 'original-uploads.tar.gz', 'r:gz') as archivo:
        miembros = {}
        for miembro in archivo.getmembers():
            nombre = PurePosixPath(miembro.name)
            exigir(not nombre.is_absolute() and '..' not in nombre.parts
                   and '\\' not in miembro.name and ':' not in miembro.name, 'Ruta no admitida en el archivo.')
            if miembro.isdir():
                continue
            exigir(miembro.isfile(), 'No se admiten enlaces ni archivos especiales.')
            clave = nombre.as_posix().removeprefix('uploads/')
            exigir(clave in inventario and clave not in miembros, 'Archivo inesperado o duplicado: ' + clave)
            exigir(hashlib.sha256(archivo.extractfile(miembro).read()).hexdigest() == inventario[clave]['sha256'],
                   'Contenido no coincidente: ' + clave)
            miembros[clave] = miembro
        exigir(set(miembros) == set(inventario), 'Faltan archivos del inventario.')
        # Todas las verificaciones anteriores son de lectura. Solo ahora se crea la copia independiente.
        uploads = destino / '.local/uploads'
        uploads.mkdir(parents=True, exist_ok=False)
        for clave, miembro in miembros.items():
            salida = uploads / clave
            salida.parent.mkdir(parents=True, exist_ok=True)
            with salida.open('xb') as copia:
                copia.write(archivo.extractfile(miembro).read())
    with (destino / '.env').open('x', encoding='utf-8', newline='\n') as entorno:
        entorno.write('VALIDACION_DB_PASSWORD=' + secrets.token_hex(32) + '\n')
        entorno.write('VALIDACION_JWT_SECRET=' + base64.b64encode(secrets.token_bytes(64)).decode('ascii') + '\n')
    print('Preparados 54 uploads independientes y credenciales nuevas en validacion/.env (ignorados por Git).')
    print('No se han creado contenedores ni modificado bases de datos.')


if __name__ == '__main__':
    main()
