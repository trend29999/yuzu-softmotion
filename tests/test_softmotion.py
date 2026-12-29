"""Run with python -m unittest discover -s tests after installing requirements."""
from pathlib import Path
import hashlib
import json
import unittest
import torch
import numpy as np
from softmotion.model import SoftMotion, HISTORY
from softmotion.drives import inputs, CHALLENGES, HELD, EXCLUSION_RADIUS, PROFILES, CHANNELS
from softmotion.teacher import simulate

ROOT=Path(__file__).resolve().parents[1]


class SoftMotionChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        torch.set_num_threads(3)
        cls.net=SoftMotion.load(ROOT/'model.safetensors')
        doc=json.loads((ROOT/'reports/fixture.json').read_text())
        cls.drives=torch.tensor(doc['drives'],dtype=torch.float32)[None]
        cls.reference=doc['fields']

    def test_fixture(self):
        with torch.inference_mode():
            p=self.net(self.drives).flatten(2)
        self.assertEqual(p.shape,(1,240,243))
        for key,values in self.reference.items():
            self.assertLess(float((p[0,int(key)]-torch.tensor(values)).abs().max()),.001)

    def test_release_config(self):
        cfg=json.loads((ROOT/'config.json').read_text())
        data=(ROOT/cfg['weights_file']).read_bytes()
        self.assertEqual(hashlib.sha256(data).hexdigest(),cfg['weights_sha256'])
        self.assertEqual(cfg['receptive_field_frames'],HISTORY)
        self.assertEqual(cfg['dilations'],[b.dilation for b in self.net.blocks])
        self.assertEqual(cfg['trainable_parameters'],sum(p.numel() for p in self.net.parameters()))
        self.assertEqual(cfg['fixed_basis_values'],self.net.basis.numel())
        self.assertEqual(cfg['spatial_modes'],self.net.basis.shape[0])
        self.assertEqual(cfg['input']['names'],list(CHANNELS))
        self.assertEqual(cfg['input_features'],self.net.input.in_channels)
        self.assertEqual(cfg['conditioning_features'],self.net.blocks[0].gate.in_channels)
        with torch.no_grad():
            y=self.net(torch.tensor(cfg['input']['rest'])[None,None])
        self.assertEqual(list(y.shape)[2:],cfg['output']['shape'][2:])
        self.assertEqual(torch.count_nonzero(y).item(),0)

    def test_causality(self):
        with torch.no_grad():
            two=self.drives.expand(2,-1,-1).clone()
            # The fixture has already released by frame 133. Apply a new
            # impulse on just one branch and keep the shared prefix intact.
            two[1,133:145,1]=12.
            out=self.net(two)
        self.assertTrue(torch.allclose(out[0,:133],out[1,:133],atol=.0001))
        self.assertGreater(float(torch.max(abs(out[0,133:145]-out[1,133:145]))),1.)

    def test_clipped_input_and_settling(self):
        inp=torch.zeros(2,HISTORY+1,22)
        inp[0,0,1]=1800.
        inp[1,0,1]=18.
        inp[:,:,8:10]=.45
        inp[:,:,10:16]=torch.tensor(PROFILES['low'])
        with torch.no_grad():
            out=self.net(inp)
        self.assertTrue(torch.allclose(out[0],out[1],atol=.0001))
        self.assertEqual(torch.count_nonzero(out[:,-1]).item(),0)
        self.assertGreater(float(out[0].abs().max()),1.)
        inp[0,0,2]=float('nan')
        with self.assertRaises(ValueError): self.net(inp)

    def test_teacher(self):
        raw=np.zeros((2,200,10),dtype='float32')
        raw[:,:,8:]=.4
        raw[1,10:40,5]=-30
        y=simulate(raw)
        self.assertEqual(float(np.max(np.abs(y[0]))),0)
        self.assertLess(float(y[1,36,122]),-8)
        self.assertLess(float(np.max(np.abs(y[1,-1]))),.01)

    def test_reference_seed(self):
        raw=inputs('challenge',8)
        np.testing.assert_array_equal(self.drives[0].numpy(),raw[CHALLENGES.index('release')])
        y=simulate(raw)
        with torch.no_grad():
            p=self.net(torch.from_numpy(raw)).numpy().reshape(y.shape)
        self.assertLess(np.sqrt(3*np.mean((p-y)**2)),1.5)
        self.assertGreater(np.abs(y).max(),8.)

    def test_disjoint_shapes(self):
        for split in ('train','valid','test'):
            x=inputs(split,128)
            d=np.linalg.norm(x[:,0,None,10:16]-HELD[None],axis=-1)
            self.assertGreater(float(np.min(d)),EXCLUSION_RADIUS)
        grid=inputs('challenge',64)[:,0,10:16]
        np.testing.assert_array_equal(grid,np.repeat(HELD,len(CHALLENGES),axis=0))

    def test_invariant_holds_and_recovery(self):
        x=torch.zeros(4,600,22)
        x[:,:,8:10]=.45
        x[:,15:360,17]=1.
        x[:2,15:360,18]=-1.
        x[2:,15:360,16]=1.
        for j in range(4):
            x[j,:,10:16]=torch.tensor(PROFILES['low' if j%2 else 'compact'])
        with torch.inference_mode():
            y=self.net(x)
            self.assertLess(float(y[:2,300,4,4,2].max()),-4.)
            self.assertGreater(float(y[2:,300,4,4,0].min()),4.)
            self.assertGreater(float((y[0,300]-y[1,300]).abs().max()),1.)
            torch.testing.assert_close(y[:,170],y[:,355],atol=.0003,rtol=0.)
            self.assertEqual(torch.count_nonzero(y[:,-1]).item(),0)
            self.assertTrue(torch.equal(self.net(x[:,:,:10]),self.net(torch.nn.functional.pad(x[:,:,:10],(0,12)))))


if __name__=='__main__':
    unittest.main()
