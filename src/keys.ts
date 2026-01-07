export type ActorKey<ActorType extends string = string> = {
  actorType: ActorType;
  instanceId: string;
};

export const toActorKeyString = (
  actorType: string,
  instanceId: string
): string => `${actorType}/${instanceId}`;

export const toActorPath = (actorType: string, instanceId: string): string =>
  `/${toActorKeyString(actorType, instanceId)}`;

export const parseActorKeyString = (actorKeyString: string): ActorKey => {
  const slash = actorKeyString.indexOf("/");
  if (slash <= 0 || slash >= actorKeyString.length - 1) {
    throw new Error(
      `Invalid actor key "${actorKeyString}". Expected "actorType/instanceId".`
    );
  }
  return {
    actorType: actorKeyString.slice(0, slash),
    instanceId: actorKeyString.slice(slash + 1),
  };
};
