import Std

namespace CanonicalThickness

def band (actual required upper : Int) : Nat :=
  if actual < required then 0 else if actual <= upper then 1 else 2

theorem below_required (actual required upper : Int) (h : actual < required) :
    band actual required upper = 0 := by
  simp [band, h]

theorem within_band (actual required upper : Int)
    (lower : required <= actual) (higher : actual <= upper) :
    band actual required upper = 1 := by
  have notLow : ¬ actual < required := by omega
  simp [band, notLow, higher]

theorem above_band (actual required upper : Int)
    (ordered : required <= upper) (above : upper < actual) :
    band actual required upper = 2 := by
  have lower : required <= actual := by omega
  have notLow : ¬ actual < required := by omega
  have notInside : ¬ actual <= upper := by omega
  simp [band, notLow, notInside]

theorem lower_boundary (required upper : Int) (ordered : required <= upper) :
    band required required upper = 1 := by
  exact within_band required required upper (by omega) ordered

theorem upper_boundary (required upper : Int) (ordered : required <= upper) :
    band upper required upper = 1 := by
  exact within_band upper required upper ordered (by omega)

theorem ordered_outputs (first second required upper : Int) (h : first <= second) :
    band first required upper <= band second required upper := by
  by_cases firstLow : first < required
  · simp [band, firstLow]
  · have secondNotLow : ¬ second < required := by omega
    by_cases firstInside : first <= upper
    · simp [band, firstLow, secondNotLow, firstInside]
      split <;> omega
    · have secondAbove : ¬ second <= upper := by omega
      simp [band, firstLow, secondNotLow, firstInside, secondAbove]

end CanonicalThickness
