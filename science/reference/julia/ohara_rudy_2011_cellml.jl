# Independent reference for the Rust O'Hara-Rudy 2011 (endocardial) model.
#
# generated/ohara_rudy_2011.jl is produced mechanically from the Chaste CellML file
# by cellml_to_julia.py (no hand transcription). All 41 states are differential;
# there are no algebraic unknowns. The stimulus (10 ms start, 0.5 ms pulses every
# 1000 ms, taken from the file) makes the right-hand side discontinuous, so the
# integration is split at the stimulus edges and each smooth piece is solved with
# Vern9 at rtol = atol = 1e-10.
#
# Samples every 0.1 ms over 0-2000 ms (two beats) are written to
# reference/data/ohara_rudy_2011_cellml.csv.
#
# Run from science/:  julia reference/julia/ohara_rudy_2011_cellml.jl

using OrdinaryDiffEq, DelimitedFiles

include(joinpath(@__DIR__, "generated", "ohara_rudy_2011.jl"))

const OUT = joinpath(@__DIR__, "..", "data", "ohara_rudy_2011_cellml.csv")
const WANT = ["membrane__v", "intracellular_ions__cai", "intracellular_ions__cass",
              "intracellular_ions__cajsr", "intracellular_ions__nai", "intracellular_ions__ki"]
const N = length(STATE_NAMES)
@assert all(MASS .== 1.0)

# Stimulus constants (membrane__i_Stim_*) as written in the generated file.
const START, DUR, PERIOD = 10.0, 0.5, 1000.0
const T_END = 2000.0

rhs!(du, u, p, t) = f!(du, u, p, t)

# The pulse is closed on both ends ([start, start+dur]), so a piece that begins
# just after an edge starts at nextfloat(edge).
edges = Float64[0.0]
for k in 0:1
    push!(edges, START + k * PERIOD, START + k * PERIOD + DUR)
end
push!(edges, T_END)
# Sub-intervals: 0-10 (off), 10-10.5 (on), (10.5-1010 off), 1010-1010.5 (on), (1010.5-2000 off)
# For "on" pieces the start is the edge itself; for "off" pieces it is just after the edge.
pieces = [(edges[i] == 0.0 ? 0.0 : (i % 2 == 0 ? edges[i] : nextfloat(edges[i])), edges[i + 1]) for i in 1:length(edges) - 1]

cols = [findfirst(==(w), STATE_NAMES) for w in WANT]
times = [k / 10 for k in 0:Int(T_END * 10)]
rows = Vector{Vector{Float64}}(undef, length(times))

u = copy(u0)
global next_sample = 1
for (a, b) in pieces
    prob = ODEProblem(rhs!, u, (a, b))
    sol = solve(prob, Vern9(); reltol = 1e-10, abstol = 1e-10, maxiters = 10^8, dtmax = 0.5)
    println("piece [", a, ", ", b, "]  retcode: ", sol.retcode, "  steps: ", length(sol.t))
    @assert sol.retcode == ReturnCode.Success
    global next_sample
    while next_sample <= length(times) && times[next_sample] <= b
        t = times[next_sample]
        if t >= a || next_sample == 1
            rows[next_sample] = vcat(t, sol(t)[cols])
            next_sample += 1
        else
            break
        end
    end
    global u = sol.u[end]
end
@assert next_sample == length(times) + 1

data = reduce(vcat, (r' for r in rows))
open(OUT, "w") do io
    println(io, join(vcat("t", WANT), ","))
    writedlm(io, data, ',')
end
println("wrote ", OUT, " (", size(data, 1), " rows)")
