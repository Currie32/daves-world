//! Models compiled from CellML files by `tools/cellml_to_rust.py`.
//!
//! Every module here is generated: do not edit it. Change the CellML file (or
//! the compiler) and run `tools/generate_all.sh`. Each module exposes the
//! variable tables (`STATE_NAMES`, `PARAMETER_NAMES`, `ALGEBRAIC_NAMES` and
//! their units), the defaults from the file, and a `Model` that implements
//! `solver::OdeSystem`.

pub mod smith2004;
pub mod ohara_rudy_2011;
