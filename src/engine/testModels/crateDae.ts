/**
 * A small invented Collada model for tests. It has the traits of the models
 * that SketchUp exports: inch units, Z up, shared nodes and triangles.
 *
 * In the file, it is a crate of 40 x 20 x 10 inches (x, y, z). Its sides and
 * bottom are red. Its top has a texture.
 */
export const CRATE_DAE = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset>
    <unit meter="0.0254" name="inch"/>
    <up_axis>Z_UP</up_axis>
  </asset>
  <library_visual_scenes>
    <visual_scene id="scene">
      <node name="crate"><instance_node url="#body"/></node>
    </visual_scene>
  </library_visual_scenes>
  <library_nodes>
    <node id="body" name="body">
      <instance_geometry url="#sides">
        <bind_material><technique_common>
          <instance_material symbol="red" target="#redMaterial"/>
        </technique_common></bind_material>
      </instance_geometry>
      <instance_geometry url="#top">
        <bind_material><technique_common>
          <instance_material symbol="wood" target="#woodMaterial"/>
        </technique_common></bind_material>
      </instance_geometry>
    </node>
  </library_nodes>
  <library_geometries>
    <geometry id="sides">
      <mesh>
        <source id="sidePositions">
          <float_array id="sidePositionArray" count="24">0 0 0 40 0 0 40 20 0 0 20 0 0 0 10 40 0 10 40 20 10 0 20 10</float_array>
          <technique_common><accessor source="#sidePositionArray" count="8" stride="3"/></technique_common>
        </source>
        <vertices id="sideVertices"><input semantic="POSITION" source="#sidePositions"/></vertices>
        <triangles count="10" material="red">
          <input semantic="VERTEX" source="#sideVertices" offset="0"/>
          <p>0 2 1 0 3 2 0 1 5 0 5 4 1 2 6 1 6 5 2 3 7 2 7 6 3 0 4 3 4 7</p>
        </triangles>
      </mesh>
    </geometry>
    <geometry id="top">
      <mesh>
        <source id="topPositions">
          <float_array id="topPositionArray" count="12">0 0 10 40 0 10 40 20 10 0 20 10</float_array>
          <technique_common><accessor source="#topPositionArray" count="4" stride="3"/></technique_common>
        </source>
        <source id="topUvs">
          <float_array id="topUvArray" count="8">0 0 1 0 1 1 0 1</float_array>
          <technique_common><accessor source="#topUvArray" count="4" stride="2"/></technique_common>
        </source>
        <vertices id="topVertices"><input semantic="POSITION" source="#topPositions"/></vertices>
        <triangles count="2" material="wood">
          <input semantic="VERTEX" source="#topVertices" offset="0"/>
          <input semantic="TEXCOORD" source="#topUvs" offset="1"/>
          <p>0 0 1 1 2 2 0 0 2 2 3 3</p>
        </triangles>
      </mesh>
    </geometry>
  </library_geometries>
  <library_images>
    <image id="woodImage"><init_from>model/wood.png</init_from></image>
  </library_images>
  <library_materials>
    <material id="redMaterial" name="red"><instance_effect url="#redEffect"/></material>
    <material id="woodMaterial" name="wood"><instance_effect url="#woodEffect"/></material>
  </library_materials>
  <library_effects>
    <effect id="redEffect">
      <profile_COMMON>
        <technique sid="COMMON"><lambert>
          <diffuse><color>0.8 0.1 0.2 1</color></diffuse>
        </lambert></technique>
      </profile_COMMON>
    </effect>
    <effect id="woodEffect">
      <profile_COMMON>
        <newparam sid="woodSurface"><surface type="2D"><init_from>woodImage</init_from></surface></newparam>
        <newparam sid="woodSampler"><sampler2D><source>woodSurface</source></sampler2D></newparam>
        <technique sid="COMMON"><lambert>
          <diffuse><texture texture="woodSampler" texcoord="UVSET0"/></diffuse>
        </lambert></technique>
      </profile_COMMON>
    </effect>
  </library_effects>
  <scene><instance_visual_scene url="#scene"/></scene>
</COLLADA>
`;

/** A 1 x 1 green PNG, the texture of the crate. */
export const WOOD_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNg+M8AAAICAQB7CYF4AAAAAElFTkSuQmCC";
