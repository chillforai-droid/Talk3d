# TALK3D — Five Cartoon Characters Blender & GLB Pipeline

This directory contains the Blender (`bpy`) automation script for sculpting, editing, and re-exporting TALK3D's five featured cartoon 3D character models:

1. **Aarav** (`public/models/aarav.glb`) — Friendly Boy (denim jacket over white hoodie, voluminous dark brown hair)
2. **Siya** (`public/models/siya.glb`) — Expressive Girl (pink embroidered Indian kurta, jhumkas, bindi, long dark hair)
3. **Bablu** (`public/models/bablu.glb`) — Comedy King (curly hair, striped headband, thick curved moustache, floral shirt over yellow T-shirt)
4. **Dadaji** (`public/models/dadaji.glb`) — Wise Mentor (white hair & full beard, round spectacles, cream kurta & patterned red shawl)
5. **Rudra** (`public/models/rudra.glb`) — Attitude Boy (styled dark hair, light beard, black leather jacket & silver Om pendant)

## Included `.glb` Assets vs. Studio Blender Sculpting

- Ready-to-run rigged `.glb` models are pre-generated in `public/models/*.glb` via Node.js (`scripts/generate-five-characters-glb.mjs`), complete with:
  - 22 humanoid skeleton bones (`Hips`, `Spine`, `Chest`, `Neck`, `Head`, `Jaw`, `LeftEye`, `RightEye`, shoulders/arms/hands, legs/feet)
  - 22 facial morph targets (`jawOpen`, `mouthClose`, `mouthSmile`, `mouthFrown`, 7 visemes `viseme_aa/E/I/O/U/FF/PP`, `eyeBlinkLeft/Right`, `eyeLookIn/Out`, brows, and 4 expression keys `exprHappy/Sad/Angry/Surprise`)
  - Embedded PBR PNG textures and 4 `AnimationClip`s (`APose`, `TPose`, `Idle`, `TalkTest`)
- If you want hand-sculpted Pixar/Disney-style organic detail or custom cloth creases in **Blender 3.6+ / 4.x**:

```bash
blender --background --python tools/blender/build_talk3d_five_characters.py -- --out tools/blender/out --save-blend
```

Open any generated `.blend` file in Blender's **Sculpt Mode** or **Texture Paint**, preserve the exact 22 bone names and 22 shape-key names, and export to `public/models/<name>.glb` (`glTF 2.0 Binary`, `+Y Up`, `Shape Keys` & `Skinning` enabled).
