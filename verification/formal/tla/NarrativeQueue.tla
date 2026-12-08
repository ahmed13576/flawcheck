-------------------------- MODULE NarrativeQueue --------------------------
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Keys, Cap, MaxWork, SplitFinish, IgnoreDuplicateGuard, IgnoreCap
VARIABLES entry, active, waiting
vars == <<entry, active, waiting>>
Members(s) == {s[i] : i \in 1..Len(s)}
ActiveKeys == {active[i].key : i \in 1..Len(active)}
RunningKeys == {active[i].key : i \in {j \in 1..Len(active) : active[j].phase = "running"}}
Remove(s, i) == SubSeq(s, 1, i - 1) \o SubSeq(s, i + 1, Len(s))
Work(k) == [key |-> k, phase |-> "running"]

Init ==
  /\ entry = [k \in Keys |-> "idle"]
  /\ active = <<>>
  /\ waiting = <<>>

\* Abstracts open when idle/error, retry when terminal. Both synchronously
\* claim loading, including queued work. Streaming is folded into loading.
Request(k) ==
  /\ (entry[k] \in {"idle", "complete", "error"} \/ (IgnoreDuplicateGuard /\ entry[k] = "loading"))
  /\ entry' = [entry EXCEPT ![k] = "loading"]
  /\ IF Len(active) < Cap \/ IgnoreCap
        THEN /\ active' = Append(active, Work(k))
             /\ waiting' = waiting
        ELSE /\ waiting' = Append(waiting, k)
             /\ active' = active

\* A callback publishes terminal state before the promise's .finally(finish).
Terminal(i, outcome) ==
  /\ SplitFinish
  /\ i \in 1..Len(active)
  /\ active[i].phase = "running"
  /\ outcome \in {"complete", "error"}
  /\ entry' = [entry EXCEPT ![active[i].key] = outcome]
  /\ active' = [active EXCEPT ![i].phase = "terminal"]
  /\ UNCHANGED waiting

Release(i) ==
  /\ SplitFinish
  /\ i \in 1..Len(active)
  /\ active[i].phase = "terminal"
  /\ UNCHANGED entry
  /\ IF Len(waiting) > 0
        THEN /\ active' = Append(Remove(active, i), Work(Head(waiting)))
             /\ waiting' = Tail(waiting)
        ELSE /\ active' = Remove(active, i)
             /\ waiting' = waiting

\* Restricted baseline: assumes callback + finally are atomic. This is NOT
\* the full current source's interleaving model.
AtomicFinish(i, outcome) ==
  /\ ~SplitFinish
  /\ i \in 1..Len(active)
  /\ outcome \in {"complete", "error"}
  /\ entry' = [entry EXCEPT ![active[i].key] = outcome]
  /\ IF Len(waiting) > 0
        THEN /\ active' = Append(Remove(active, i), Work(Head(waiting)))
             /\ waiting' = Tail(waiting)
        ELSE /\ active' = Remove(active, i)
             /\ waiting' = waiting

Next == (\E k \in Keys : Request(k))
        \/ (\E i \in 1..Len(active), outcome \in {"complete", "error"} :
              Terminal(i, outcome) \/ AtomicFinish(i, outcome))
        \/ (\E i \in 1..Len(active) : Release(i))
Spec == Init /\ [][Next]_vars
WorkBound == Len(active) + Len(waiting) <= MaxWork

TypeOK ==
  /\ entry \in [Keys -> {"idle", "loading", "complete", "error"}]
  /\ active \in Seq([key : Keys, phase : {"running", "terminal"}])
  /\ waiting \in Seq(Keys)
WithinCap == Len(active) <= Cap
NoDuplicateRequests ==
  /\ Cardinality(ActiveKeys) = Len(active)
  /\ Cardinality(Members(waiting)) = Len(waiting)
  /\ ActiveKeys \cap Members(waiting) = {}
LoadingHasWork == {k \in Keys : entry[k] = "loading"} = RunningKeys \cup Members(waiting)
=============================================================================
