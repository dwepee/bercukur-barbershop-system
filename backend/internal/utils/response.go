package utils

import "github.com/gin-gonic/gin"

func SuccessJSON(c *gin.Context, statusCode int, message string, data any) {
	c.JSON(statusCode, gin.H{
		"success": true,
		"message": message,
		"data":    data,
	})
}

func ErrorJSON(c *gin.Context, statusCode int, message string, errorCode string) {
	payload := gin.H{
		"success": false,
		"message": message,
	}
	if errorCode != "" {
		payload["error_code"] = errorCode
	}
	c.JSON(statusCode, payload)
}