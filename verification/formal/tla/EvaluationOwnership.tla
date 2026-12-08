----------------------- MODULE EvaluationOwnership -----------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Epochs, None, LiveOffPolicy, PublishWrongEpoch, DuplicateRequests
VARIABLES current, mounted, enabled, extraction, payload, starts, visible
vars == <<current, mounted, enabled, extraction, payload, starts, visible>>

Init ==
  /\ current = None
  /\ mounted = FALSE
  /\ enabled = TRUE
  /\ extraction = [e \in Epochs |-> "idle"]
  /\ payload = [e \in Epochs |-> None]
  /\ starts = [e \in Epochs |-> 0]
  /\ visible = None

\* Mount/remount keeps the cached session. A new keyed fiber observes only e.
Mount(e) ==
  /\ current' = e
  /\ mounted' = TRUE
  /\ visible' = IF enabled /\ extraction[e] = "ready" THEN payload[e] ELSE None
  /\ UNCHANGED <<enabled, extraction, payload, starts>>

Unmount ==
  /\ mounted
  /\ mounted' = FALSE
  /\ visible' = None
  /\ UNCHANGED <<current, enabled, extraction, payload, starts>>

\* Retained, non-failing session subset only. Failure retry and settled cache
\* eviction exist in source but are deliberately outside this model.
\* The running/ready cached session prevents another extraction on remount.
Begin(e) ==
  /\ mounted /\ current = e /\ enabled
  /\ (extraction[e] = "idle" \/ (DuplicateRequests /\ extraction[e] = "running"))
  /\ starts[e] < 2
  /\ extraction' = [extraction EXCEPT ![e] = "running"]
  /\ starts' = [starts EXCEPT ![e] = @ + 1]
  /\ UNCHANGED <<current, mounted, enabled, payload, visible>>

\* Old work may finish and populate its own retained cache. It cannot publish
\* into a different mounted epoch. This abstracts keyed React fiber ownership.
Finish(e) ==
  /\ extraction[e] = "running"
  /\ extraction' = [extraction EXCEPT ![e] = "ready"]
  /\ payload' = [payload EXCEPT ![e] = e]
  /\ visible' = IF mounted /\ enabled /\ (current = e \/ PublishWrongEpoch)
                 THEN e ELSE visible
  /\ UNCHANGED <<current, mounted, enabled, starts>>

\* Proposed Phase 24 behavior ONLY. The current implementation has no runtime
\* off switch. No cancellation is assumed: Finish may still update its cache.
Disable ==
  /\ LiveOffPolicy /\ enabled
  /\ enabled' = FALSE
  /\ visible' = None
  /\ UNCHANGED <<current, mounted, extraction, payload, starts>>

Next == (\E e \in Epochs : Mount(e) \/ Begin(e) \/ Finish(e)) \/ Unmount \/ Disable
Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ current \in Epochs \cup {None}
  /\ mounted \in BOOLEAN /\ enabled \in BOOLEAN
  /\ extraction \in [Epochs -> {"idle", "running", "ready"}]
  /\ payload \in [Epochs -> Epochs \cup {None}]
  /\ starts \in [Epochs -> 0..2]
  /\ visible \in Epochs \cup {None}
CacheOwnsPayload == \A e \in Epochs : payload[e] \in {None, e}
NoStalePublication == visible = None \/ (mounted /\ visible = current)
NoDuplicateExtraction == \A e \in Epochs : starts[e] <= 1
NoPublicationWhenOff == enabled \/ visible = None
=============================================================================
