"""Mesh transfer and posture unit tests with synthetic adult sports-form patches."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np
from scipy.spatial.transform import Rotation

from softmotion.rig import Patch,save_profiles


def grid(side,width=31,height=33,depth=.09,drop=0.,offset=.086):
    u,v=np.meshgrid(np.linspace(-1,1,width),np.linspace(-1,1,height))
    z=depth*np.maximum(0.,1.-u*u-(v+drop)**2)**.65
    return np.stack([(1 if side=='left' else -1)*(offset+u*.098),v*.113,.057+z],axis=-1).reshape(-1,3)


class RetargetTests(unittest.TestCase):
    def test_size_independent(self):
        field=np.broadcast_to(np.array([9,6,-4]),(4,9,9,3))
        for w,h,side in [(17,15,'left'),(51,33,'right'),(101,127,'left')]:
            vertices=grid(side,w,h)
            ref=vertices.copy()
            patch=Patch.fit(vertices,side)
            d=patch.offsets(field)
            self.assertEqual(d.shape,(4,w*h,3))
            np.testing.assert_array_equal(vertices,ref)
            np.testing.assert_allclose(d[0,w*h//2],[.009*patch.sign,.006,-.004],atol=1e-7)
            self.assertTrue((d[:,:w,:]==0).all())
            self.assertTrue((d[:,-w:,:]==0).all())

    def test_profile_and_mirror(self):
        left=Patch.fit(grid('left',depth=.115,drop=.23),'left')
        right=Patch.fit(grid('right',depth=.115,drop=.23),'right')
        compact=Patch.fit(grid('left',depth=.072),'left')
        np.testing.assert_allclose(left.profile,right.profile,atol=1.e-6)
        self.assertGreater(left.profile[0]-compact.profile[0],1)
        self.assertGreater(left.profile[3],.35)
        self.assertLess(left.profile[4],-.2)
        np.testing.assert_allclose(left.centre,[-right.centre[0],*right.centre[1:]])
        with TemporaryDirectory() as tmp:
            out=Path(tmp)/'profile.json'
            save_profiles(out,left,right)
            data=json.loads(out.read_text())
            self.assertEqual(data['format'],'Yuzu-SoftMotion-2')
            self.assertEqual(data['left'],left.profile.tolist())

    def test_pose_and_units(self):
        left=Patch.fit(grid('left'),'left')
        right=Patch.fit(grid('right'),'right')
        rotations=Rotation.from_euler('Z',[90]*9,degrees=True).as_matrix()
        x=left.inputs(rotations)
        np.testing.assert_allclose(x[:,16],-1.,atol=1.e-6)
        np.testing.assert_allclose(x[:,17],1.,atol=1.e-6)
        np.testing.assert_allclose(x[:,16],-right.inputs(rotations)[:,16])
        rotations=Rotation.from_euler('X',[-90]*9,degrees=True).as_matrix()
        np.testing.assert_allclose(left.inputs(rotations)[:,18],-1.,atol=1.e-6)
        ident=np.repeat(np.eye(3)[None],9,axis=0)
        rotations=Rotation.from_euler('Y',[27.5]*9,degrees=True).as_matrix()
        arms=np.tile([0.,1.,0.],(9,1))
        x=left.inputs(rotations,arm_direction=arms,pelvis=ident)
        np.testing.assert_allclose(x[:,19],1.)
        np.testing.assert_allclose(x[:,21],.5,atol=1e-6)
        time=np.arange(9)/60.
        translation=np.stack([time**2,0*time,0*time],axis=1)
        x=left.inputs(ident,translation)
        np.testing.assert_allclose(x[2:,0],-2.,atol=1e-5)
        np.testing.assert_array_equal(x[:2,:3],0.)

    def test_invalid_bounds_and_mask(self):
        v=grid('left')
        with self.assertRaises(ValueError):Patch.fit(v,'right')
        with self.assertRaises(ValueError):Patch.fit(v*1000,'left')
        with self.assertRaises(ValueError):Patch.fit(v[:2],'left')
        with self.assertRaises(ValueError):Patch.fit(np.zeros_like(v),'left')
        with self.assertRaises(ValueError):Patch.fit(v,'left',profile=[-5]*6)
        p=Patch.fit(v,'left',mask=np.zeros(len(v)))
        self.assertEqual(abs(p.offsets(np.ones((9,9,3)))).max(),0.)
        with self.assertRaises(ValueError):p.inputs(np.zeros((1,3,3)))
        with self.assertRaises(ValueError):p.inputs(np.eye(3)[None],arm_direction=np.zeros((1,3)))
        with self.assertRaises(ValueError):p.offsets(np.zeros((5,5,3)))


if __name__=='__main__':unittest.main()
