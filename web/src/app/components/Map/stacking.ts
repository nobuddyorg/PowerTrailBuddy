import type { LayerGroup, Path } from 'leaflet';

// Last to first, so the group keeps its own order.
function sendToBack(group: LayerGroup) {
  for (const layer of group.getLayers().reverse())
    (layer as Path).bringToBack();
}

/** Stacks these groups at the very bottom, the first one lowest: the shared canvas draws in the order things were added, whatever their group. */
export function stackAtBottom(...groups: LayerGroup[]) {
  for (const group of groups.reverse()) sendToBack(group);
}
