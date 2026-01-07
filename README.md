I want to use this approach to build an fully typed actor system.

The goal is for actor clients to expose both common and actor specific RPC apis so that other

So, for example:

const clienta = ClientA.get('default')
clienta.listClientIds()
clienta.somethingSpecific()

const clientb = ClientB.get('default')
clientb.listClientIds()
clientb.somethingDifferent()

Each actor would use it's "type" as a path namespace, ie. clienta/default and clientb/default in the example above.

Each client would also store common / custom data in it's store, which other clients could then sync / read.

Can you help me think through how I could acheive this?
