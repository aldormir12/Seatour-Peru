import unittest
from unittest.mock import patch
import administrar


class GuardasTest(unittest.TestCase):
    def test_rechaza_volumen_principal_antes_de_cualquier_sql(self):
        fake={'Config':{'Labels':{'com.docker.compose.project':'seatour-perf','com.seatour.environment':'performance-isolated'}},
              'Mounts':[{'Type':'volume','Name':'seatour_postgres_data','Destination':'/var/lib/postgresql/data','RW':True}]}
        with patch.object(administrar,'inspect',return_value=fake),patch.object(administrar,'sql') as execute:
            with self.assertRaisesRegex(RuntimeError,'Volumen no autorizado'):
                administrar.guard()
            execute.assert_not_called()


if __name__=='__main__':
    unittest.main()
