# SignBridge — GLB Rest Direction Audit

Source: `web/public/models/hand_anatomical_baked.glb` and `web/public/models/boneMap.json`.

## Method
- Read the GLB node TRS, skin joint order, inverse-bind matrices, vertex positions, `JOINTS_0`, and `WEIGHTS_0`.
- For nonterminal segments, computed the child origin in world space, then transformed that vector into the current joint's local frame.
- For terminal segments, selected `Nails` vertices with skin weight > 0.5 for the terminal joint, transformed them into that joint's local bind frame, and used their weighted centroid direction as a directional proxy.
- Checked `jointWorld × inverseBindMatrix` against identity for every skin joint.

## Bind-pose consistency
- Maximum absolute identity residual: `4.039e-06`.
- All five nail groups are fully weighted (weight 1.0) to their corresponding distal joint.

## Rest directions (joint-local frame)
| Joint | Direction | Source |
|---|---:|---|
| `radius_ulna` | `—` | root branches into five finger chains |
| `thumb_trapez` | `0.0000, 1.0000, -0.0000` | child world position transformed into joint local frame |
| `thumb_meta` | `-0.0000, 1.0000, 0.0000` | child world position transformed into joint local frame |
| `thumb_prox` | `0.0000, 1.0000, -0.0000` | child world position transformed into joint local frame |
| `thumb_dist` | `0.0821, 0.9965, -0.0154` | weighted centroid of Nails vertices in joint local bind frame |
| `index_meta` | `-0.0000, 1.0000, 0.0000` | child world position transformed into joint local frame |
| `index_prox` | `-0.0000, 1.0000, 0.0000` | child world position transformed into joint local frame |
| `index_midd` | `-0.0000, 1.0000, 0.0000` | child world position transformed into joint local frame |
| `index_dist` | `0.1324, 0.9803, 0.1464` | weighted centroid of Nails vertices in joint local bind frame |
| `midd_meta` | `-0.0000, 1.0000, 0.0000` | child world position transformed into joint local frame |
| `midd_prox` | `-0.0000, 1.0000, -0.0000` | child world position transformed into joint local frame |
| `midd_midd` | `0.0000, 1.0000, -0.0000` | child world position transformed into joint local frame |
| `midd_dist` | `0.1246, 0.9921, -0.0146` | weighted centroid of Nails vertices in joint local bind frame |
| `ring_meta` | `0.0000, 1.0000, -0.0000` | child world position transformed into joint local frame |
| `ring_prox` | `-0.0000, 1.0000, 0.0000` | child world position transformed into joint local frame |
| `ring_midd` | `0.0000, 1.0000, 0.0000` | child world position transformed into joint local frame |
| `ring_dist` | `0.1629, 0.9865, -0.0140` | weighted centroid of Nails vertices in joint local bind frame |
| `pinky_meta` | `0.0000, 1.0000, 0.0000` | child world position transformed into joint local frame |
| `pinky_prox` | `0.0000, 1.0000, 0.0000` | child world position transformed into joint local frame |
| `pinky_midd` | `-0.0000, 1.0000, 0.0000` | child world position transformed into joint local frame |
| `pinky_dist` | `0.0934, 0.9938, 0.0595` | weighted centroid of Nails vertices in joint local bind frame |

## Limits
- Terminal directions are nail-centroid proxies, not exact fingertip endpoints.
- The report does not define the MediaPipe coordinate transform.
- No quaternion, bind pose, or GLB asset is modified.
- A paired MediaPipe capture and known matching GLB pose are still required before calibration.
