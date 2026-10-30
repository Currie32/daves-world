# Independent reference for the Rust Smith 2004 model.
#
# generated/smith2004.jl is produced mechanically from the curated CellML file
# by cellml_to_julia.py (no hand transcription). Its one algebraic equation
# (septal force balance) is solved inside the right-hand side by bisection on
# the generated residual; the remaining 10 ODEs are integrated with Vern9
# (9th order) at tight tolerance. The Rust model uses a different integrator
# (Dormand–Prince 5(4)) and Newton for the septum, so agreement checks both the
# equations and the numerics.
#
# (An implicit mass-matrix DAE solve with Rodas5P stalls at t = 0: the
# "freeze while closed" valve law makes the right-hand side discontinuous.)
#
# Run from science/:  julia reference/julia/smith2004_cellml.jl

using OrdinaryDiffEq, DelimitedFiles

include(joinpath(@__DIR__, "generated", "smith2004.jl"))

const OUT = joinpath(@__DIR__, "..", "data", "smith2004_cellml.csv")
const WANT = ["V_lv", "V_rv", "V_pa", "V_pu", "V_ao", "V_vc", "Q_mt", "Q_av", "Q_tc", "Q_pv"]
const N = length(STATE_NAMES) - 1   # differential states; the last unknown is algebraic
@assert MASS[end] == 0.0 && all(MASS[1:N] .== 1.0)

# Septal volume such that the generated residual is zero (it increases monotonically).
function septum!(full, du, t)
    resid(x) = (full[end] = x; f!(du, full, nothing, t); du[end])
    lo, hi = -500.0, 500.0
    @assert resid(lo) < 0 < resid(hi)
    for _ in 1:80
        mid = (lo + hi) / 2
        resid(mid) < 0 ? (lo = mid) : (hi = mid)
    end
    full[end] = (lo + hi) / 2
end

function rhs!(dy, y, p, t)
    full = vcat(y, 0.0)
    du = similar(full)
    septum!(full, du, t)
    f!(du, full, nothing, t)
    dy .= du[1:N]
end

prob = ODEProblem(rhs!, u0[1:N], (0.0, 7.5))   # 10 beats; the CellML cycles 14 beats only
sol = solve(prob, Vern9(); reltol = 1e-12, abstol = 1e-12, saveat = 0.001, dtmax = 1e-3, maxiters = 10^8)
println("retcode: ", sol.retcode, "  points: ", length(sol.t))

cols = [findfirst(n -> endswith(n, "__" * w), STATE_NAMES) for w in WANT]
data = hcat(sol.t, [[u[c] for u in sol.u] for c in cols]...)
open(OUT, "w") do io
    println(io, join(vcat("t", WANT), ","))
    writedlm(io, data, ',')
end
println("wrote ", OUT)
