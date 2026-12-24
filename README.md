# Ana Kata

A viewer for four-dimensional objects. Turn them through the fourth dimension, invert them, slice them, and watch what
happens to their 3D projection. *Ana* and *kata* are Charles Howard Hinton's words for the two directions along the
fourth axis, w.

**[Try it in your browser](https://chiranjivee.github.io/spatial-dimensions-viz/)**

```
npm install
npm run dev      # http://localhost:5173
npm test         # geometry checked against published counts
npm run build    # static site in dist/
```

Every push to `main` is tested, built and published to the page above.

It needs a browser with WebGL 2. Nothing is sent anywhere; imported models stay in the page.

## What you can look at

| Group | Objects |
| --- | --- |
| Polytopes | 120-cell, 600-cell, 24-cell and every other uniform shape in their families (up to 14,400 corners), duoprisms, prisms, all ten regular star polytopes, snub 24-cell, grand antiprism, the E₈ root figure |
| Everyday things in 4D | An apple you can bite, a doughnut, a mug of coffee and a rubber duck, in real colours. Also an ordinary 3D kidney, whose stone can be lifted out through w without cutting it |
| Surfaces | Calabi–Yau section, Klein bottle, Lawson surfaces, Clifford torus, projective plane, Riemann surfaces, a knotted torus |
| Curves and flows | Hopf fibration, torus knots, two hyperchaotic attractors |
| Fractals and solids | Quaternion Julia sets, Juliabrot, hypersponge, polytope flakes, tiger, ditorus, 4D gyroid |
| Handed 3D objects | Trefoil knot and seashell, for seeing a turn through w produce a mirror image |
| Make your own | The graph of any complex function, a surface from four formulas, or an OBJ / OFF / 4OFF model swept or coned into 4D |

## Playing with them

- **Turn.** The six thumbwheels turn the six planes of 4D space. Drag, flick, or press the arrow beside one to keep it
  spinning. Dragging the stage looks around; hold Shift (or use the switch below the wheels) to push the object through w.
  On a touch screen, slide two fingers.
- **Project.** *Perspective* enlarges what is nearer in w. *Parallel* drops w. *Stereo* is stereographic projection, which
  bends straight edges into arcs.
- **Slice.** See only what lies in our 3D space, and move the handle on the w axis to pass through the object.
- **Invert.** Mirror any axis, turn over through w, send every point through the centre, swap corners for cells, or slide
  *Inside out* to invert in a 3-sphere.
- **Colour.** Orange is ana (+w), blue is kata (−w). In a slice, colour shows which way each cut cell faces along w.

Keys: Space pauses, R resets, X Y Z W mirror, O turns over through w.

## How it is put together

```
src/math      rotations, projection and inversion on the CPU, and the formula parser
src/shapes    generators; catalog.ts lists every object and its settings
src/render    engine.ts draws; shaders.ts holds the 4D-to-3D transform; slicer.ts cuts meshes
src/ui        controls
```

- Uniform polytopes come from Wythoff's construction: reflect one point in four mirrors until nothing new appears, then
  read off edges, faces and cells as orbits.
- 4D positions go to the GPU once. Every turn, projection and inversion happens in the vertex shader, so dense objects
  stay interactive. `math/view4d.ts` mirrors that shader for slicing and export: change both together.
- Glass faces use weighted order-independent blending, so nothing needs sorting.
- Fractals and thick tori are distance functions, ray marched in their 3D slice. They have no projection and no mesh export.
- Everyday things are distance functions too, but each is a list of simple parts that are round through w wherever the real
  object is round. That list also runs on the CPU, which gives them a projection (seven nested sheets) and mesh export.

To add an object, write a `build` function that returns a `Shape` and list it in `src/shapes/catalog.ts`.
For another everyday thing, write its list of parts in `src/shapes/everyday.ts`; the shader is generated from it.
A catalogue entry can also have a `limit` (what its settings may not do) and a `story` (a sequence to play from the stage),
as the kidney stone does.
