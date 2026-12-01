/** Trusted public HTML artifacts available to article authors and readers. */
export const topologyArtifacts = [
  {
    id: 'system',
    title: 'Mixtape — System Topology',
    imageUrl: 'https://www.crossroads.place/artifacts/system/system-topology.png',
    htmlUrl: 'https://www.crossroads.place/artifacts/system/system-topology.html',
  },
  {
    id: 'platform',
    title: 'Mixtape — Platform Map',
    imageUrl: 'https://www.crossroads.place/artifacts/platform/platform-topology.png',
    htmlUrl: 'https://www.crossroads.place/artifacts/platform/platform-topology.html',
  },
  {
    id: 'progress',
    title: 'Mixtape — Progress Map',
    imageUrl: 'https://www.crossroads.place/artifacts/platform/platform-progress-topology.png',
    htmlUrl: 'https://www.crossroads.place/artifacts/platform/platform-progress-topology.html',
  },
  {
    id: 'loom',
    title: 'Loom — Internal Architecture',
    imageUrl: 'https://www.crossroads.place/artifacts/loom/loom-topology-enhanced.png',
    htmlUrl: 'https://www.crossroads.place/artifacts/loom/loom-topology-enhanced.html',
  },
  {
    id: 'practice',
    title: 'Mixtape — Practice Map',
    imageUrl: 'https://www.crossroads.place/artifacts/practice/practice-map.png',
    htmlUrl: 'https://www.crossroads.place/artifacts/practice/practice-map.html',
  },
] as const

export type TopologyArtifact = (typeof topologyArtifacts)[number]

export function getTopologyArtifact(id: unknown): TopologyArtifact | undefined {
  return topologyArtifacts.find(artifact => artifact.id === id)
}
