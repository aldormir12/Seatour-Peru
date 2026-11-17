import json, unittest
from pathlib import Path
import catalogo

class CatalogoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.c=json.loads((catalogo.ROOT/'.local/k6/catalogo.json').read_text())
    def test_identity(self):
        self.assertEqual(self.c['base'],'http://127.0.0.1:18080')
        self.assertEqual(self.c['proyecto'],'seatour-perf')
    def test_unique_accounts(self):
        emails=[a['correo'] for pool in self.c['cuentas'].values() for a in pool]
        self.assertEqual(len(emails),len(set(emails)))
        self.assertTrue(all(e.endswith('@seatour-perf.example.invalid') for e in emails))
    def test_exclusive_resources(self):
        clients=self.c['cuentas']['CLIENTE'][:110]
        salidas=[a['salida'] for a in clients if 'salida' in a]
        self.assertEqual(len(salidas),len(set(salidas)))
        self.assertGreaterEqual(len(salidas),37)
        self.assertNotIn(self.c['publicacion'],self.c['moderacion'])
        self.assertEqual(len(set(self.c['moderacion'])),2)
        reviews=[a['resena']['reserva'] for a in clients if 'resena' in a]
        self.assertEqual(len(reviews),len(set(reviews)))
    def test_no_external_images(self):
        self.assertTrue(all(p.startswith('/api/tours/imagenes/') and '..' not in p for p in self.c['imagenes']))
    def test_minimum_roles(self):
        self.assertGreaterEqual(len(self.c['cuentas']['ADMIN']),2)
        self.assertGreaterEqual(len(self.c['cuentas']['OPERADOR']),8)
        self.assertGreaterEqual(len(self.c['cuentas']['CLIENTE']),110)

if __name__=='__main__': unittest.main()
