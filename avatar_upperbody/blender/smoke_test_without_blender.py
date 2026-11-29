"""Menjalankan build_upperbody.py dengan bpy/bmesh/mathutils palsu (MagicMock) untuk menangkap
kesalahan Python (nama, argumen, alur) tanpa Blender. BUKAN pengganti menjalankan di Blender."""
import sys, types, runpy, tempfile
from unittest.mock import MagicMock

for name in ('bpy', 'bmesh', 'mathutils'):
    sys.modules[name] = MagicMock(name=name)
out = tempfile.mkdtemp()
for extra in ([], ['--no-render']):
    sys.argv = ['build_upperbody.py', '--'] + ['--out', out] + extra
    runpy.run_path(__file__.replace('smoke_test_without_blender.py', 'build_upperbody.py'), run_name='__main__')
    print('smoke OK', extra)
