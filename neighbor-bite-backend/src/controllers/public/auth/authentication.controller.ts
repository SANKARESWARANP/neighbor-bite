import type { Request, Response } from "express";
import { User } from "../../../models";

export const Login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email ||
      !password
    ) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    const existingUser = await User.findOne({
        where: {
            email: email
        }
    })

    if(existingUser){
        res.status(403).json({"User already created"})
    }

    return res.status(200).json({
      message: "Login successful",
    });
  } catch (error) {
    console.error("Login failed:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};