import csv
import json
from pathlib import Path
import tempfile
import unittest
from generar import generate, PROFILES, text_copy, png


class FixturesTest(unittest.TestCase):
    def test_repetir_semilla_e_instante_reproduce_datos_y_archivos(self):
        with tempfile.TemporaryDirectory() as tmp:
            a=generate(Path(tmp)/'a',reference='2026-10-26T20:00:00Z',departures=20,pixels=32)
            b=generate(Path(tmp)/'b',reference='2026-10-26T20:00:00Z',departures=20,pixels=32)
            self.assertEqual(a,b)
            c=generate(Path(tmp)/'c',seed=42,reference='2026-10-26T20:00:00Z',departures=20,pixels=32)
            self.assertNotEqual(a['copias_sha256']['reservas'],c['copias_sha256']['reservas'])

    def test_los_tres_perfiles_y_relaciones_basicas(self):
        with tempfile.TemporaryDirectory() as tmp:
            for profile in PROFILES:
                m=generate(Path(tmp)/profile,profile=profile,reference='2026-10-26T20:00:00Z',departures=20,photos=1,pixels=32)
                self.assertEqual(m['tablas']['usuarios'],sum(PROFILES[profile][k] for k in ['clientes','operadores','administradores']))
                self.assertEqual(m['tablas']['reservas'],120)
                self.assertGreater(m['tablas']['experiencias_publicaciones'],0)
                self.assertGreater(m['tablas']['experiencias_evaluaciones_contextuales'],0)
                self.assertEqual(m['tablas']['experiencias_fotografias'],m['tablas']['experiencias_publicaciones'])

    def test_parametros_y_formato_copy(self):
        with self.assertRaises(ValueError):
            generate('/no-escribir',photos=6)
        with self.assertRaises(ValueError):
            generate('/no-escribir',reference='2026-10-26')
        self.assertEqual(text_copy(None),r'\N')
        self.assertEqual(text_copy('a\tb\nc\\d'),'a\\tb\\nc\\\\d')
        self.assertEqual(png('fixture',32)[:8],b'\x89PNG\r\n\x1a\n')


if __name__=='__main__':
    unittest.main()
