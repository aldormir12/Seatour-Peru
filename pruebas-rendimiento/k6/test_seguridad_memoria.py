"""Pruebas en memoria: nunca crean k6 ni trafico."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import seguridad_memoria as safety


def sample(free=2, used=6, commit_free=4, commit_limit=16):
    return dict(ram_total_bytes=(free + used)*safety.GIB,
                ram_used_bytes=used*safety.GIB,
                commit_limit_bytes=commit_limit*safety.GIB,
                commit_available_bytes=commit_free*safety.GIB)


class SafetyTests(unittest.TestCase):
    def test_profiles_and_boundaries(self):
        self.assertFalse(safety.memory_issues(sample(free=1.5), '5', True))
        self.assertTrue(safety.memory_issues(sample(free=1.49), '5', True))
        for levels in ('20', '50', '100', '200', '5,20,50,100,200'):
            self.assertTrue(safety.memory_issues(sample(free=2.99), levels, True))
            self.assertFalse(safety.memory_issues(sample(free=3), levels, True))

    def test_pressure_and_missing_measurement(self):
        for reading in ({}, sample(free=.49), sample(free=.6, used=15),
                        sample(commit_free=.7), sample(commit_free=.24, commit_limit=2)):
            self.assertTrue(safety.memory_issues(reading))
        self.assertFalse(safety.memory_issues(sample(free=.6, used=6)))
        self.assertTrue(safety.memory_issues(sample(commit_free=1.5), starting=True))

    def test_preflight_blocks_process(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(safety, 'Host') as host, patch.object(safety.subprocess, 'Popen') as launch:
            host.return_value.sample.return_value = sample(free=.4)
            self.assertEqual(86, safety.supervise(['FAKE'], '5', Path(folder)/'evidence'))
            launch.assert_not_called()

    def test_runtime_pressure_stops_only_child(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(safety, 'Host') as host, patch.object(safety.subprocess, 'Popen') as launch:
            host.return_value.sample.side_effect = [sample(), sample(commit_free=.1)]
            child = launch.return_value
            child.poll.return_value = None
            child.wait.side_effect = [safety.subprocess.TimeoutExpired('FAKE', 10), 0]
            self.assertEqual(86, safety.supervise(['FAKE'], '5', Path(folder)/'evidence'))
            child.terminate.assert_called_once()
            child.kill.assert_called_once()

    def test_sensor_failure_stops_child(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(safety, 'Host') as host, patch.object(safety.subprocess, 'Popen') as launch:
            host.return_value.sample.side_effect = [sample(), OSError()]
            launch.return_value.poll.return_value = None
            self.assertEqual(86, safety.supervise(['FAKE'], '5', Path(folder)/'evidence'))
            launch.return_value.terminate.assert_called_once()

    def test_child_exit_propagates(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(safety, 'Host') as host, patch.object(safety.subprocess, 'Popen') as launch:
            host.return_value.sample.return_value = sample()
            launch.return_value.poll.return_value = 99
            launch.return_value.returncode = 99
            self.assertEqual(99, safety.supervise(['FAKE'], '5', Path(folder)/'evidence'))
            launch.return_value.terminate.assert_not_called()

    def test_cpu_and_disk_still_block_low_profile(self):
        import validacion_final as validation
        from types import SimpleNamespace
        for cpu, disk_free, blocked in ((74, 10, False), (75, 10, True),
                                        (10, 9.99, True), (None, 10, True)):
            reading = dict(sample(), cpu_pct=cpu)
            with patch.object(validation.monitor, 'Host') as host, patch.object(validation.time, 'sleep'), patch.object(validation.shutil, 'disk_usage') as disk:
                host.return_value.sample.return_value = reading
                disk.return_value = SimpleNamespace(free=disk_free*safety.GIB)
                result = validation.resources('5')
                self.assertEqual(not blocked, result['apto_segun_minimos_orientativos'])


if __name__ == '__main__':
    unittest.main()
