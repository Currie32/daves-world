# CellML model files

Curated CellML files the compiler (`tools/cellml_to_rust.py`) and the Julia reference generator
(`reference/julia/cellml_to_julia.py`) read. Do not edit them.

## smith_chase_nokes_shaw_wake_2004.cellml

Physiome Model Repository workspace `smith_chase_nokes_shaw_wake_2004` @ f7b732c
(Smith, Chase, Nokes, Shaw & Wake 2004, *Med Eng Phys* 26:131-139).
`smith_chase_nokes_shaw_wake_2004.hints.json` gives the starting guess and bracket for its one implicit equation.

## ohara_rudy_2011_endo.cellml

- Model: O'Hara T, Virag L, Varro A, Rudy Y. Simulation of the undiseased human cardiac ventricular
  action potential: model formulation and experimental validation. *PLoS Comput Biol* 2011;7:e1002061,
  doi:10.1371/journal.pcbi.1002061. Endocardial cell variant (`celltype` = 0).
- Source: the Chaste project's curated CellML repository, https://github.com/Chaste/cellml,
  file `cellml/ohara_rudy_2011_endo.cellml` at commit `e28b040483d728bf88cbb59539d974f03f19852f` (2020-01-27).
- sha256: `c615fd645a9f68af0d4cf8441d513e37226558bb4262d4d446adb024b2eaada5`
- CellML 1.0, 554 variables; includes a periodic stimulus (`membrane__i_Stim_*`: start 10 ms,
  amplitude -80 uA/uF, period 1000 ms, duration 0.5 ms). The IKr conductance parameter is `IKr__GKr_b`.
- Planned second independent reference: the authors' own C++/MATLAB code,
  https://rudylab.wustl.edu/code-downloads/ (not yet used; the current reference is the same CellML solved in Julia).
