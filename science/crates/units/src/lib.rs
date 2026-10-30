//! Zero-cost physical quantities for the cardiovascular model.
//!
//! Constructors are named after the unit (`Pressure::mmhg(120.0)`), getters
//! are `in_<unit>()`. Each quantity stores its value in the clinical units the physiology
//! literature uses (mmHg, mL, s), so model parameters can be copied from papers
//! without conversion. Only dimensionally valid arithmetic compiles: for
//! example `Elastance * Volume` is a `Pressure`, `Pressure / Resistance` a `Flow`.

use std::ops::{Add, AddAssign, Div, Mul, Neg, Sub, SubAssign};

/// Pa per conventional mmHg: 13 595.1 kg/m³ × 9.806 65 m/s² × 0.001 m.
pub const PA_PER_MMHG: f64 = 133.322387415;

macro_rules! quantity {
    ($(#[$doc:meta])* $name:ident, $unit_fn:ident, $get_fn:ident) => {
        $(#[$doc])*
        #[derive(Debug, Clone, Copy, PartialEq, PartialOrd, Default)]
        pub struct $name(f64);

        impl $name {
            pub const ZERO: $name = $name(0.0);
            #[inline]
            pub const fn $unit_fn(v: f64) -> Self {
                $name(v)
            }
            #[inline]
            pub const fn $get_fn(self) -> f64 {
                self.0
            }
            #[inline]
            pub fn abs(self) -> Self {
                $name(self.0.abs())
            }
            #[inline]
            pub fn max(self, o: Self) -> Self {
                $name(self.0.max(o.0))
            }
            #[inline]
            pub fn min(self, o: Self) -> Self {
                $name(self.0.min(o.0))
            }
        }
        impl Add for $name {
            type Output = $name;
            #[inline]
            fn add(self, o: $name) -> $name {
                $name(self.0 + o.0)
            }
        }
        impl Sub for $name {
            type Output = $name;
            #[inline]
            fn sub(self, o: $name) -> $name {
                $name(self.0 - o.0)
            }
        }
        impl AddAssign for $name {
            #[inline]
            fn add_assign(&mut self, o: $name) {
                self.0 += o.0;
            }
        }
        impl SubAssign for $name {
            #[inline]
            fn sub_assign(&mut self, o: $name) {
                self.0 -= o.0;
            }
        }
        impl Neg for $name {
            type Output = $name;
            #[inline]
            fn neg(self) -> $name {
                $name(-self.0)
            }
        }
        impl Mul<f64> for $name {
            type Output = $name;
            #[inline]
            fn mul(self, k: f64) -> $name {
                $name(self.0 * k)
            }
        }
        impl Mul<$name> for f64 {
            type Output = $name;
            #[inline]
            fn mul(self, q: $name) -> $name {
                $name(self * q.0)
            }
        }
        impl Div<f64> for $name {
            type Output = $name;
            #[inline]
            fn div(self, k: f64) -> $name {
                $name(self.0 / k)
            }
        }
        /// Ratio of two like quantities is dimensionless.
        impl Div for $name {
            type Output = f64;
            #[inline]
            fn div(self, o: $name) -> f64 {
                self.0 / o.0
            }
        }
    };
}

quantity!(/// Pressure in mmHg.
    Pressure, mmhg, in_mmhg);
quantity!(/// Volume in mL.
    Volume, ml, in_ml);
quantity!(/// Volumetric flow in mL/s.
    Flow, ml_per_s, in_ml_per_s);
quantity!(/// Rate of change of flow in mL/s².
    FlowRate, ml_per_s2, in_ml_per_s2);
quantity!(/// Time in s.
    Time, s, in_s);
quantity!(/// Frequency in 1/s.
    Frequency, per_s, in_per_s);
quantity!(/// Elastance (inverse compliance) in mmHg/mL.
    Elastance, mmhg_per_ml, in_mmhg_per_ml);
quantity!(/// Hydraulic resistance in mmHg·s/mL.
    Resistance, mmhg_s_per_ml, in_mmhg_s_per_ml);
quantity!(/// Inertance in mmHg·s²/mL.
    Inertance, mmhg_s2_per_ml, in_mmhg_s2_per_ml);
quantity!(/// Inverse volume in 1/mL (exponential stiffness coefficients).
    PerVolume, per_ml, in_per_ml);

impl Pressure {
    pub fn from_pascal(pa: f64) -> Self {
        Pressure(pa / PA_PER_MMHG)
    }
    pub fn in_pascal(self) -> f64 {
        self.0 * PA_PER_MMHG
    }
}
impl Flow {
    pub fn in_l_per_min(self) -> f64 {
        self.0 * 60.0 / 1000.0
    }
}
impl Frequency {
    pub fn per_min(bpm: f64) -> Self {
        Frequency(bpm / 60.0)
    }
    pub fn in_bpm(self) -> f64 {
        self.0 * 60.0
    }
    pub fn period(self) -> Time {
        Time(1.0 / self.0)
    }
}

macro_rules! product {
    ($a:ident * $b:ident = $c:ident) => {
        impl Mul<$b> for $a {
            type Output = $c;
            #[inline]
            fn mul(self, o: $b) -> $c {
                $c(self.0 * o.0)
            }
        }
        impl Mul<$a> for $b {
            type Output = $c;
            #[inline]
            fn mul(self, o: $a) -> $c {
                $c(self.0 * o.0)
            }
        }
        impl Div<$a> for $c {
            type Output = $b;
            #[inline]
            fn div(self, o: $a) -> $b {
                $b(self.0 / o.0)
            }
        }
        impl Div<$b> for $c {
            type Output = $a;
            #[inline]
            fn div(self, o: $b) -> $a {
                $a(self.0 / o.0)
            }
        }
    };
}

product!(Elastance * Volume = Pressure);
product!(Flow * Resistance = Pressure);
product!(Flow * Time = Volume);
product!(FlowRate * Inertance = Pressure);
product!(FlowRate * Time = Flow);

/// λ·V in an exponential pressure–volume law is dimensionless.
impl Mul<Volume> for PerVolume {
    type Output = f64;
    #[inline]
    fn mul(self, v: Volume) -> f64 {
        self.0 * v.0
    }
}
